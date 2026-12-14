/**
 * Codex 宿主专用回环安全 Web 控制面板库（纯无副作用模块，可被 server.mjs 与 dashboard-cli.ts 安全复用）
 * 安全护栏：
 * - 仅监听 127.0.0.1 随机端口；严格 Host 头校验防 DNS Rebinding
 * - 一次性 256-bit 引导 Token 换取 HttpOnly+SameSite=Strict Cookie + 绑定当前源的随机会话证明 proof（防 RFC 6265 本机跨端口 Cookie 冒用）
 * - 只要请求携带引导 Token 即必须先验证并一次性消费，彻底阻断已登录态重放
 * - 每次响应独立随机 CSP script-nonce、X-Frame-Options: DENY、no-store
 * - 全量 HTTP 顶层异常捕获（错误分支绝不二次调用可能故障的 buildState）
 * - 所有子进程监听 spawn/error 事件，绝不产生未处理异常崩溃
 * - 仅有效认证请求刷新 30 分钟空闲退出计时器；/shutdown 需持有 adminToken
 */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import type { DashboardState, HealthCheckResult } from "../shared/types.js";
import { CliLoginBusyError, cliLoginProvider, createCliLoginManager } from "../core/cli-login.js";
import {
  applyTeamPreset,
  loadConfig,
  loadConfigBundle,
  memberIdSchema,
  resolveDataDir,
  saveConfig,
} from "../core/config.js";
import { discoverLocalSubscriptions, probeEnvironment } from "../core/envprobe.js";
import { probeSingleMember, runHealthCheck } from "../core/health.js";
import { withFileLock, withFileLockAsync } from "../core/lock.js";
import { BUILTIN_PROVIDERS, loadProviderCatalog, presetSchema, removeLocalProvider, saveLocalProvider, TEAM_PRESETS } from "../core/providers/catalog.js";
import { checkedPath, ensurePrivateDirectory, writePrivateAtomic } from "../core/private-files.js";
import { credentialValue, redactSecrets, redactStructured, registerRuntimeSecret, SENSITIVE_ENV_VARS } from "../core/security.js";
import { deleteSecret, getSecretSource, getVaultBackendInfo, resolveSecret, setSecret, validateSecret } from "../core/secrets.js";
import { clearHistory, getRunDetail, listRuns } from "../core/store.js";

const filename = fileURLToPath(import.meta.url);
const DASHBOARD_VERSION = "3.1.1";
const MAX_BODY_BYTES = 512 * 1024;
const MAX_WRITE_BYTES = 16 * 1024;
const MAX_LOGIN_BYTES = 4 * 1024;
const loginInput = z.object({ providerId: cliLoginProvider }).strict();
const emptyInput = z.object({}).strict();
const secretName = z.object({ envName: z.string() }).strict();
const secretInput = secretName.extend({ value: z.string() });
const providerId = z.object({ id: z.string() }).strict();
class BodyTooLarge extends Error {}
const IDLE_TIMEOUT_MS = 30 * 60 * 1000;
const BOOTSTRAP_TOKEN_TTL_MS = 5 * 60 * 1000;
const COOKIE_NAME = "m3t_dash_sid";

const ALLOWED_PANEL_TOOLS = new Set([
  "app_get_state",
  "app_save_config",
  "app_apply_preset",
  "app_probe_member",
  "app_run_health_check",
  "app_get_run_detail",
  "app_clear_history",
]);

export interface DashboardRuntimeInfo {
  pid: number;
  port: number;
  adminToken: string;
  startedAt: string;
  version: string;
}

export interface StartedDashboardServer {
  server: Server;
  port: number;
  baseUrl: string;
  bootstrapToken: string;
  adminToken: string;
  issueBootstrapToken: () => string;
  close: () => Promise<void>;
}

function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    out[part.slice(0, eq).trim()] = part.slice(eq + 1).trim();
  }
  return out;
}

async function readJsonBody(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  if (Number(req.headers["content-length"]) > maxBytes) {
    req.resume();
    throw new BodyTooLarge("请求体过大");
  }
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new BodyTooLarge("请求体过大"));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (size > maxBytes) return;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text && maxBytes === MAX_BODY_BYTES) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(text);
        if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
          reject(new Error("JSON 顶层必须是对象"));
          return;
        }
        resolve(parsed as Record<string, unknown>);
      } catch {
        reject(new Error("无效的 JSON 请求体"));
      }
    });
    req.on("error", reject);
  });
}

function loadDashboardHtml(customPath?: string): string {
  for (const candidate of [
    customPath,
    process.env.M3T_APP_HTML,
    join(dirname(filename), "dashboard.html"),
    join(dirname(filename), "../../dist/dashboard.html"),
  ]) {
    if (!candidate) continue;
    try {
      return readFileSync(candidate, "utf8");
    } catch {
      /* try next */
    }
  }
  return '<!doctype html><meta charset="utf-8"><p>多模型协同面板尚未构建，请先运行 npm run build。</p>';
}

function sendJson(res: ServerResponse, status: number, body: unknown, extraHeaders: Record<string, string> = {}) {
  if (res.writableEnded) return;
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": String(Buffer.byteLength(payload)),
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    ...extraHeaders,
  });
  res.end(payload);
}

function allowedHost(hostHeader: string | undefined, port: number): boolean {
  if (!hostHeader) return false;
  const normalized = hostHeader.trim().toLowerCase();
  return normalized === `127.0.0.1:${port}` || normalized === `localhost:${port}`;
}

function allowedOrigin(req: IncomingMessage): boolean {
  return req.headers.origin === "http://" + req.headers.host && req.headers["x-m3t-request"] === "1";
}

const RESERVED_RELAY_ENVS = new Set([
  ...SENSITIVE_ENV_VARS.map(v => v.toUpperCase()),
  ...BUILTIN_PROVIDERS.map(p => p.credentialEnv?.toUpperCase()).filter((v): v is string => !!v),
]);

// Shared by the authenticated broker and the terminal wizard. The secret is
// separated before the strict local-provider schema or its writer sees it.
export function saveSubscriptionRelay(dataDir: string, body: Record<string, unknown>) {
  const { secretValue, createOnly, ...entry } = body;
  const fields = ["id", "label", "labelEn", "category", "adapter", "baseUrl", "credentialEnv",
    "apiKeyRequired", "defaultModel", "modelSuggestions"];
  if (
    typeof entry.label !== "string"
    || typeof entry.id !== "string"
    || (createOnly !== undefined && typeof createOnly !== "boolean")
    || Object.keys(entry).some(key => !fields.includes(key))
  ) {
    throw new Error("Invalid relay");
  }
  const normalizedId = entry.id.trim().toLowerCase();
  if (secretValue !== undefined) {
    if (typeof entry.credentialEnv !== "string" || typeof secretValue !== "string") throw new Error("Invalid credential");
    validateSecret(entry.credentialEnv, secretValue);
    registerRuntimeSecret(secretValue);
    if (JSON.stringify(entry).includes(JSON.stringify(secretValue))) throw new Error("Credential in public fields");
  }
  // B2 彻底修复：使用跨进程文件锁包裹冲突检查、密钥写入、中转落盘与条件回滚，杜绝并发竞态与凭据串用
  return withFileLock(join(dataDir, "runtime", "relay.lock"), () => {
    const existingCatalog = loadProviderCatalog(dataDir);
    const existingRelay = existingCatalog.find(p => p.source === "local" && p.id.toLowerCase() === normalizedId);
    if (createOnly === true && existingRelay) {
      throw new Error("Custom relay ID already exists");
    }
    if (typeof entry.credentialEnv === "string" && entry.credentialEnv.trim()) {
      const envName = entry.credentialEnv.trim();
      const envUpper = envName.toUpperCase();
      if (RESERVED_RELAY_ENVS.has(envUpper)) {
        throw new Error("Custom relay cannot reuse a built-in provider or CLI credential env var");
      }
      if (existingCatalog.some(p => p.source === "local" && p.id.toLowerCase() !== normalizedId && p.credentialEnv?.toUpperCase() === envUpper)) {
        throw new Error("Custom relay credential env var is already used by another relay");
      }
      if (credentialValue(envName)) {
        throw new Error("Custom relay cannot reuse an existing host environment variable");
      }
      const inVault = getSecretSource(dataDir, envName) === "vault";
      // 新建中转禁止绑定或覆盖已存在的仓内凭据；修改已有中转的端点时禁止静默继承旧密钥
      if (!existingRelay && inVault) {
        throw new Error("New custom relay cannot bind an existing vault credential");
      }
      if (
        existingRelay
        && typeof entry.baseUrl === "string"
        && existingRelay.baseUrl !== entry.baseUrl.trim()
        && existingRelay.credentialEnv?.toUpperCase() === envUpper
        && secretValue === undefined
      ) {
        throw new Error("Changing a custom relay endpoint requires providing a new credential");
      }
    }
    let wroteSecret = false;
    let hadVaultSecret = false;
    let previousVaultSecret: string | undefined;
    if (typeof entry.credentialEnv === "string" && typeof secretValue === "string") {
      hadVaultSecret = getSecretSource(dataDir, entry.credentialEnv) === "vault";
      if (hadVaultSecret) previousVaultSecret = resolveSecret(dataDir, entry.credentialEnv);
      setSecret(dataDir, entry.credentialEnv, secretValue);
      wroteSecret = true;
    }
    try {
      return saveLocalProvider(dataDir, entry);
    } catch (err) {
      if (wroteSecret && typeof entry.credentialEnv === "string" && typeof secretValue === "string") {
        try {
          // 仅当仓内值仍为本次写入的值时才回滚，防止覆盖其他进程期间写入的新密钥
          if (resolveSecret(dataDir, entry.credentialEnv) === secretValue) {
            if (hadVaultSecret && previousVaultSecret !== undefined) {
              setSecret(dataDir, entry.credentialEnv, previousVaultSecret);
            } else {
              deleteSecret(dataDir, entry.credentialEnv);
            }
          }
        } catch { /* best-effort rollback */ }
      }
      throw err;
    }
  });
}

export async function startDashboardServer(opts: {
  dataDir?: string;
  htmlPath?: string;
  idleTimeoutMs?: number;
  writeRuntimeFile?: boolean;
} = {}): Promise<StartedDashboardServer> {
  const dataDir = resolveDataDir(opts.dataDir);
  const cliLogin = createCliLoginManager(dataDir);
  const idleMs = opts.idleTimeoutMs ?? IDLE_TIMEOUT_MS;
  const adminToken = randomBytes(32).toString("hex");
  const validBootstrapTokens = new Map<string, number>();
  // sid -> origin-bound session proof（由客户端保存在内存/sessionStorage，防同 IP 其他端口窃用 Cookie）
  const validSessions = new Map<string, { proof: string; origin: string }>();
  let lastHealthCheck: HealthCheckResult | undefined;
  let boundPort = 0;

  const issueBootstrapToken = () => {
    const now = Date.now();
    for (const [k, exp] of validBootstrapTokens.entries()) {
      if (exp <= now) validBootstrapTokens.delete(k);
    }
    const token = randomBytes(32).toString("hex");
    validBootstrapTokens.set(token, now + BOOTSTRAP_TOKEN_TTL_MS);
    return token;
  };
  const initialBootstrapToken = issueBootstrapToken();

  const buildState = (): DashboardState => {
    const bundle = loadConfigBundle(dataDir);
    const providers = loadProviderCatalog(dataDir);
    const env = probeEnvironment(bundle.config, dataDir, providers);
    return {
      ...bundle,
      providers,
      presets: TEAM_PRESETS,
      env,
      recentRuns: listRuns(dataDir, 50, bundle.config.security.redactSecrets),
      lastHealthCheck,
    };
  };

  let idleTimer: NodeJS.Timeout | undefined;
  const resetIdleTimer = () => {
    if (idleTimer) clearTimeout(idleTimer);
    if (idleMs > 0) {
      idleTimer = setTimeout(() => {
        void closeServer();
      }, idleMs);
      idleTimer.unref();
    }
  };

  const expectedRevisionSchema = z.string().min(1).optional();

  async function dispatchPanelTool(name: string, args: Record<string, unknown>) {
    if (!ALLOWED_PANEL_TOOLS.has(name)) {
      return { status: 403, result: { isError: true, content: [{ type: "text", text: "禁止调用非面板工具" }] } };
    }
    const loadSettings = () => ({ config: loadConfig(dataDir), dataDir, providers: loadProviderCatalog(dataDir) });
    const ok = (text: string, structuredContent: object) => ({
      status: 200,
      result: { content: [{ type: "text", text }], structuredContent },
    });
    const fail = (text: string, structuredContent: object = {}) => ({
      status: 200,
      result: { isError: true, content: [{ type: "text", text }], structuredContent },
    });

    try {
      switch (name) {
        case "app_get_state":
          return ok("面板已更新", buildState());
        case "app_save_config": {
          const expectedRevision = expectedRevisionSchema.parse(args.expectedRevision);
          saveConfig(dataDir, args.config, { expectedRevision });
          lastHealthCheck = undefined;
          return ok("配置已保存", buildState());
        }
        case "app_apply_preset": {
          const presetId = presetSchema.parse(args.presetId);
          const expectedRevision = expectedRevisionSchema.parse(args.expectedRevision);
          applyTeamPreset(dataDir, presetId, expectedRevision);
          lastHealthCheck = undefined;
          return ok("预设已应用", buildState());
        }
        case "app_probe_member": {
          const memberId = memberIdSchema.parse(args.memberId);
          const { config, providers } = loadSettings();
          if (!config.members.some((m) => m.id === memberId)) return fail("找不到指定成员");
          const item = await probeSingleMember(config, dataDir, providers, memberId);
          return ok(item.message, item);
        }
        case "app_run_health_check": {
          const { config, providers } = loadSettings();
          lastHealthCheck = await runHealthCheck(config, dataDir, providers);
          return ok(lastHealthCheck.overallOk ? "自检通过" : "部分通道不可用", lastHealthCheck);
        }
        case "app_get_run_detail": {
          const id = z.string().min(1).parse(args.id);
          const redact = loadConfig(dataDir).security.redactSecrets;
          const detail = getRunDetail(dataDir, id, redact);
          if (!detail) return fail("未找到该记录");
          return ok("已读取运行详情", detail);
        }
        case "app_clear_history": {
          if (args.confirm !== true) {
            return fail("请显式确认（confirm: true）后再清空历史记录", { ok: false });
          }
          clearHistory(dataDir);
          return ok("历史已清空", { ok: true });
        }
        default:
          return { status: 403, result: { isError: true, content: [{ type: "text", text: "未知面板工具" }] } };
      }
    } catch (error) {
      // B8 修复：错误分支绝不再调用可能已故障的 buildState()，防止二次异常逃逸
      return fail(redactSecrets(error instanceof Error ? error.message : String(error)));
    }
  }

  const runtimeDir = join(dataDir, "runtime");
  const runtimeFile = join(runtimeDir, "dashboard.json");

  async function handleSubscriptionRequest(path: string, method: string, body: Record<string, unknown>) {
    if (path === "/api/cli-login") {
      const { providerId } = loginInput.parse(body);
      const login = await cliLogin.start(providerId);
      lastHealthCheck = undefined;
      return { ok: true, login, state: buildState() };
    }
    if (path === "/api/cli-login-status") {
      emptyInput.parse(body);
      const login = cliLogin.getStatus();
      const state = buildState();
      const discovery = await discoverLocalSubscriptions(dataDir, state.config, state.providers);
      return { ok: true, login, state, discovery };
    }
    if (path === "/api/discover") {
      emptyInput.parse(body);
      const discovery = await discoverLocalSubscriptions(dataDir, loadConfig(dataDir), loadProviderCatalog(dataDir));
      return { ok: true, discovery };
    }
    let result;
    if (path === "/api/secret" && method === "POST") {
      const { envName, value } = secretInput.parse(body);
      setSecret(dataDir, envName, value);
      result = { envName, source: "vault" };
    } else if (path === "/api/secret") {
      const { envName } = secretName.parse(body);
      deleteSecret(dataDir, envName);
      result = { envName };
    } else if (method === "POST") {
      const provider = saveSubscriptionRelay(dataDir, body);
      result = { providerId: provider.id };
    } else {
      const { id } = providerId.parse(body);
      removeLocalProvider(dataDir, id);
      result = { id };
    }
    lastHealthCheck = undefined;
    return { ok: true, ...result, state: buildState() };
  }

  async function handleRequest(req: IncomingMessage, res: ServerResponse) {
    if (!allowedHost(req.headers.host, boundPort)) {
      sendJson(res, 403, { error: "Forbidden Host" });
      return;
    }

    let url: URL;
    try {
      url = new URL(req.url ?? "/", `http://127.0.0.1:${boundPort}`);
    } catch {
      sendJson(res, 400, { error: "Malformed URL" });
      return;
    }
    const path = url.pathname;
    const method = (req.method ?? "GET").toUpperCase();

    if (method === "GET" && path === "/healthz") {
      sendJson(res, 200, { ok: true, host: "codex-dashboard", pid: process.pid, version: DASHBOARD_VERSION });
      return;
    }

    // GET / 返回注入了随机 CSP nonce 与 HTTP 传输标记的真实 dashboard.html
    if (method === "GET" && (path === "/" || path === "/index.html")) {
      const nonce = randomBytes(16).toString("base64");
      const rawHtml = loadDashboardHtml(opts.htmlPath);
      const html = rawHtml
        .replace("<style>", `<style nonce="${nonce}">`)
        .replace(
          "<script>",
          `<script nonce="${nonce}">window.__M3T_HTTP_MODE__=true;</script>\n    <script nonce="${nonce}">`,
        );
      res.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": String(Buffer.byteLength(html)),
        "Cache-Control": "no-store",
        "X-Frame-Options": "DENY",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "Content-Security-Policy":
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}' 'unsafe-inline'; img-src data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'`,
      });
      res.end(html);
      return;
    }

    // POST /api/auth：B5 + B6 彻底修复
    // - 只要提交了引导 token，就必须先校验并一次性消费（杜绝已登录态漏消费导致重放）
    // - 仅在不提交 token 时允许凭有效 Cookie + 已有会话证明复用
    // - 签发 HttpOnly+SameSite=Strict Cookie 的同时返回绑定当前源的 sessionProof（前端存 sessionStorage）
    if (method === "POST" && path === "/api/auth") {
      if (!allowedOrigin(req)) {
        sendJson(res, 403, { error: "Invalid origin or missing header" });
        return;
      }
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : "Bad request" });
        return;
      }
      const token = typeof body.token === "string" ? body.token.trim() : "";
      const cookies = parseCookies(req.headers.cookie);
      const existingSid = cookies[COOKIE_NAME];
      const existing = existingSid ? validSessions.get(existingSid) : undefined;
      const providedProof =
        typeof req.headers["x-m3t-proof"] === "string" ? req.headers["x-m3t-proof"].trim() : "";

      if (token) {
        const now = Date.now();
        let matchedKey: string | undefined;
        for (const [candidate, exp] of validBootstrapTokens.entries()) {
          if (exp > now && safeEqual(candidate, token)) {
            matchedKey = candidate;
            break;
          }
        }
        if (!matchedKey) {
          sendJson(res, 401, { error: "认证令牌无效或已过期，请重新打开面板" });
          return;
        }
        // 一次性消费令牌，无论是否已有旧 Cookie 均签发全新会话与证明
        validBootstrapTokens.delete(matchedKey);
        if (existingSid) validSessions.delete(existingSid);
        const sid = randomBytes(32).toString("hex");
        const proof = randomBytes(32).toString("hex");
        validSessions.set(sid, { proof, origin: req.headers.origin! });
        resetIdleTimer();
        sendJson(
          res,
          200,
          { ok: true, proof },
          { "Set-Cookie": `${COOKIE_NAME}=${sid}; HttpOnly; SameSite=Strict; Path=/` },
        );
        return;
      }

      if (existing && existing.origin === req.headers.origin && providedProof && safeEqual(existing.proof, providedProof)) {
        resetIdleTimer();
        sendJson(res, 200, { ok: true, proof: existing.proof });
        return;
      }

      sendJson(res, 401, { error: "缺少有效认证令牌，请回到 Codex 重新调用 open_dashboard" });
      return;
    }

    // POST /api/issue-token（仅管理进程持有 adminToken 时请求签发新的一次性引导 Token）
    if (method === "POST" && path === "/api/issue-token") {
      const auth = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim() ?? "";
      if (!auth || !safeEqual(auth, adminToken)) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
      resetIdleTimer();
      sendJson(res, 200, { ok: true, token: issueBootstrapToken() });
      return;
    }

    // POST /shutdown（仅持有 adminToken 才能优雅关闭）
    if (method === "POST" && path === "/shutdown") {
      const auth = req.headers.authorization?.replace(/^Bearer\s+/i, "").trim() ?? "";
      if (!auth || !safeEqual(auth, adminToken)) {
        sendJson(res, 401, { error: "Unauthorized" });
        return;
      }
      sendJson(res, 200, { ok: true });
      setTimeout(() => void closeServer(), 20);
      return;
    }

    const write = (method === "POST" || method === "DELETE") && (path === "/api/secret" || path === "/api/provider");
    const discover = method === "POST" && path === "/api/discover";
    const login = method === "POST" && (path === "/api/cli-login" || path === "/api/cli-login-status");
    const broker = write || discover || login;
    if (broker || (method === "POST" && path === "/api/tool")) {
      if (!allowedOrigin(req)) {
        sendJson(res, 403, { error: "Forbidden origin" });
        return;
      }
      const cookies = parseCookies(req.headers.cookie);
      const sid = cookies[COOKIE_NAME];
      const session = sid ? validSessions.get(sid) : undefined;
      const providedProof =
        typeof req.headers["x-m3t-proof"] === "string" ? req.headers["x-m3t-proof"].trim() : "";
      if (!session || session.origin !== req.headers.origin || !providedProof || !safeEqual(session.proof, providedProof)) {
        sendJson(res, 401, { error: "未认证会话或会话证明无效，请重新从 Codex 打开面板" });
        return;
      }
      if (broker && !/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers["content-type"] ?? "")) {
        sendJson(res, 415, { error: "Expected application/json" });
        return;
      }
      resetIdleTimer();
      let body: Record<string, unknown>;
      try {
        body = await readJsonBody(req, login ? MAX_LOGIN_BYTES : broker ? MAX_WRITE_BYTES : MAX_BODY_BYTES);
      } catch (err) {
        sendJson(res, err instanceof BodyTooLarge ? 413 : 400, { error: "Invalid request body" });
        return;
      }
      getVaultBackendInfo(dataDir);
      if (broker) {
        try {
          const result = await handleSubscriptionRequest(path, method, body);
          sendJson(res, 200, redactStructured(result));
        } catch (err) {
          // Never serialize validation diagnostics or request fields from sensitive routes.
          if (err instanceof CliLoginBusyError) sendJson(res, 409, { error: err.message });
          else sendJson(res, 400, { error: "Invalid subscription request or unavailable storage" });
        }
        return;
      }
      const name = typeof body.name === "string" ? body.name : "";
      const args =
        body.arguments && typeof body.arguments === "object" && !Array.isArray(body.arguments)
          ? (body.arguments as Record<string, unknown>)
          : {};
      const { status, result } = await dispatchPanelTool(name, args);
      sendJson(res, status, redactStructured(result));
      return;
    }

    sendJson(res, 404, { error: "Not found" });
  }

  const server = createServer((req, res) => {
    void handleRequest(req, res).catch((err) => {
      sendJson(res, 500, { error: redactSecrets(err instanceof Error ? err.message : "Internal server error") });
    });
  });

  let closed = false;
  const closeServer = async () => {
    if (closed) return;
    closed = true;
    cliLogin.dispose();
    if (idleTimer) clearTimeout(idleTimer);
    if (opts.writeRuntimeFile) {
      try {
        const current = JSON.parse(readFileSync(runtimeFile, "utf8")) as DashboardRuntimeInfo;
        if (current.pid === process.pid && current.port === boundPort) {
          rmSync(runtimeFile, { force: true });
        }
      } catch {
        /* ignore */
      }
    }
    await new Promise<void>((resolve) => {
      server.close(() => resolve());
      server.closeAllConnections?.();
    });
  };

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === "string") {
    await closeServer();
    throw new Error("无法绑定 127.0.0.1 端口");
  }
  boundPort = addr.port;
  resetIdleTimer();

  if (opts.writeRuntimeFile) {
    ensurePrivateDirectory(runtimeDir);
    const info: DashboardRuntimeInfo = {
      pid: process.pid,
      port: boundPort,
      adminToken,
      startedAt: new Date().toISOString(),
      version: DASHBOARD_VERSION,
    };
    writePrivateAtomic(runtimeFile, JSON.stringify(info, null, 2) + "\n");
  }

  return {
    server,
    port: boundPort,
    baseUrl: `http://127.0.0.1:${boundPort}/`,
    bootstrapToken: initialBootstrapToken,
    adminToken,
    issueBootstrapToken,
    close: closeServer,
  };
}

/** 安全启动分离式子进程并等待 spawn/error 结果（B7 修复：彻底杜绝未捕获 error 事件导致宿主崩溃） */
function spawnDetachedSafe(
  command: string,
  args: string[],
  opts: { env?: NodeJS.ProcessEnv } = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const child = spawn(command, args, {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        shell: false,
        env: opts.env,
      });
      let settled = false;
      child.once("error", () => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      });
      child.once("spawn", () => {
        if (!settled) {
          settled = true;
          child.unref();
          resolve(true);
        }
      });
    } catch {
      resolve(false);
    }
  });
}

/** 用系统默认浏览器安全打开本地 URL（不经 shell、捕获异步 error 事件） */
export function openInBrowser(url: string): Promise<boolean> {
  if (process.platform === "win32") {
    return spawnDetachedSafe("rundll32.exe", ["url.dll,FileProtocolHandler", url]);
  }
  const opener = process.platform === "darwin" ? "open" : "xdg-open";
  return spawnDetachedSafe(opener, [url]);
}

async function fetchJson(url: string, init?: RequestInit): Promise<{ ok: boolean; status: number; data: unknown }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetch(url, { ...init, redirect: "error", signal: controller.signal });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, data };
  } catch {
    return { ok: false, status: 0, data: {} };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 单例确保本机回环控制面板已启动，返回可供浏览器打开的一次性链接与脱敏展示路径。
 * 注意：绝不向 MCP 模型响应输出 token！
 */
export async function ensureCodexDashboard(
  dataDir = resolveDataDir(),
  opts: { openBrowser?: boolean; serverScript?: string } = {},
): Promise<{ baseUrl: string; opened: boolean; urlFilePath: string }> {
  const runtimeDir = join(dataDir, "runtime");
  const runtimeFile = join(runtimeDir, "dashboard.json");
  const urlFilePath = join(runtimeDir, "dashboard-url.txt");
  const lockPath = join(dataDir, "dashboard.lock");
  checkedPath(dataDir, "directory");
  ensurePrivateDirectory(runtimeDir);

  let activePort = 0;
  let bootstrapToken = "";
  const tryReuseExisting = async (): Promise<boolean> => {
    if (!checkedPath(runtimeFile, "file", true)) return false;
    try {
      const info = JSON.parse(readFileSync(runtimeFile, "utf8")) as DashboardRuntimeInfo;
      if (!Number.isInteger(info?.port) || info.port < 1 || info.port > 65535 || !info.adminToken) return false;
      const health = await fetchJson(`http://127.0.0.1:${info.port}/healthz`);
      if (!health.ok || (health.data as { version?: string })?.version !== DASHBOARD_VERSION) return false;
      const issued = await fetchJson(`http://127.0.0.1:${info.port}/api/issue-token`, {
        method: "POST",
        headers: { Authorization: `Bearer ${info.adminToken}` },
      });
      const token = (issued.data as { token?: string })?.token;
      if (!issued.ok || !token) return false;
      activePort = info.port;
      bootstrapToken = token;
      return true;
    } catch {
      return false;
    }
  };

  if (!(await tryReuseExisting())) {
    const scriptPath = opts.serverScript ?? join(dirname(filename), "dashboard-server.mjs");
    if (!existsSync(scriptPath)) {
      throw new Error(`找不到回环面板服务端 ${scriptPath}，请先运行 npm run build`);
    }
    // 异步文件锁持续覆盖二次检查、拉起与 /healthz 就绪，彻底消除并发多实例竞争
    await withFileLockAsync(lockPath, async () => {
      if (await tryReuseExisting()) return;
      const launched = await spawnDetachedSafe(process.execPath, [scriptPath, "--data-dir", dataDir], {
        env: { ...process.env, M3T_DATA_DIR: dataDir },
      });
      if (!launched) throw new Error("无法拉起回环控制面板子进程");
      const deadline = Date.now() + 5000;
      while (Date.now() < deadline) {
        if (await tryReuseExisting()) break;
        await new Promise((r) => setTimeout(r, 120));
      }
    });

    if (!activePort || !bootstrapToken) {
      throw new Error("回环控制面板启动超时，请检查本机 127.0.0.1 端口权限");
    }
  }

  const baseUrl = `http://127.0.0.1:${activePort}/`;
  const fullUrl = `${baseUrl}#t=${bootstrapToken}`;
  writePrivateAtomic(urlFilePath, fullUrl + "\n");

  const shouldOpen = opts.openBrowser ?? process.env.M3T_OPEN_BROWSER !== "0";
  const opened = shouldOpen ? await openInBrowser(fullUrl) : false;
  return { baseUrl, opened, urlFilePath };
}

/** 优雅关闭已运行的回环面板进程（卸载时调用，绝不裸杀 PID） */
export async function shutdownCodexDashboard(dataDir = resolveDataDir()): Promise<boolean> {
  const runtimeFile = join(dataDir, "runtime", "dashboard.json");
  if (!existsSync(runtimeFile)) return false;
  try {
    const info = JSON.parse(readFileSync(runtimeFile, "utf8")) as DashboardRuntimeInfo;
    if (!info?.port || !info?.adminToken) return false;
    const res = await fetchJson(`http://127.0.0.1:${info.port}/shutdown`, {
      method: "POST",
      headers: { Authorization: `Bearer ${info.adminToken}` },
    });
    return res.ok;
  } catch {
    return false;
  }
}
