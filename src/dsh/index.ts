import type { IncomingMessage, ServerResponse } from "node:http";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { z } from "zod";
import type { DashboardState, HealthCheckResult, PluginConfig, TeamPresetId } from "../shared/types.js";
import { saveSubscriptionRelay } from "../codex/dashboard-server.js";
import { CliLoginBusyError, cliLoginProvider, createCliLoginManager } from "../core/cli-login.js";
import { applyTeamPreset, loadConfig, loadConfigBundle, saveConfig } from "../core/config.js";
import { discoverLocalSubscriptions, probeEnvironment } from "../core/envprobe.js";
import { probeSingleMember, runHealthCheck } from "../core/health.js";
import { withFileLock } from "../core/lock.js";
import { loadProviderCatalog, removeLocalProvider, TEAM_PRESETS } from "../core/providers/catalog.js";
import { runAdvisor, runReviewer, runWorker } from "../core/providers/engine.js";
import { redactSecrets, redactStructured } from "../core/security.js";
import { deleteSecret, getSecretSource, getVaultBackendInfo, setSecret } from "../core/secrets.js";
import { clearHistory, getRunDetail, listRuns } from "../core/store.js";

export const name = "dsh-multi-model-team";
export const API_PREFIX = "/dsh-multi-model/api";
const MAX_BODY_BYTES = 128 * 1024;
const MAX_WRITE_BYTES = 16 * 1024;
const MAX_LOGIN_BYTES = 4 * 1024;
const VALID_PRESETS = new Set(TEAM_PRESETS.map(p => p.id));
const secretSetInput = z.object({ envName: z.string(), value: z.string() }).strict();
const secretNameInput = z.object({ envName: z.string() }).strict();
const providerIdInput = z.object({ id: z.string() }).strict();
const emptyInput = z.object({}).strict();
const cliLoginInput = z.object({ providerId: cliLoginProvider }).strict();

/** DeepSeek Harness 专属默认阵容：DSH (DeepSeek) 任宿主总管，军师默认 Gemini/千问，执行与审查默认 GPT Codex */
export const DEFAULT_DSH_CONFIG: PluginConfig = {
  version: 2,
  members: [
    {
      id: "codex-main",
      name: "GPT (Codex CLI)",
      providerId: "codex-cli",
      model: "gpt-6.3-astra",
      effort: "xhigh",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "gemini-advisor",
      name: "Gemini API",
      providerId: "gemini-api",
      model: "gemini-2.5-pro",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "qwen-advisor",
      name: "通义千问 (Qwen)",
      providerId: "qwen",
      model: "qwen-plus",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "openai-fallback",
      name: "OpenAI API",
      providerId: "openai",
      model: "gpt-4.1",
      effort: "high",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "clipboard-handoff",
      name: "剪贴板接力（任意网页 AI）",
      providerId: "clipboard",
      model: "manual-web-ai",
      timeoutSec: 0,
      enabled: true,
    },
  ],
  roles: {
    advisor: {
      candidates: ["gemini-advisor", "qwen-advisor", "codex-main", "clipboard-handoff"],
    },
    worker: {
      candidates: ["codex-main", "openai-fallback"],
    },
    reviewer: {
      candidates: ["codex-main", "openai-fallback", "gemini-advisor"],
      deepReviewEffort: "ultra",
      maxReviewRounds: 2,
    },
  },
  security: {
    redactSecrets: true,
  },
  ui: {
    locale: "zh-CN",
  },
};

export function resolveDshDataDir(customDir?: string): string {
  const custom = customDir?.trim() || process.env.M3T_DSH_DATA_DIR?.trim();
  if (custom) return resolve(custom);
  const dshHome = process.env.DSH_HOME?.trim() || join(homedir(), ".dsh");
  return resolve(dshHome, "multi-model-team");
}

/** 首次初始化 DSH 独立配置目录时写入 DSH 默认阵容，已存在则绝不覆盖 */
export function ensureDshConfig(dataDir: string): void {
  const configPath = join(dataDir, "config.json");
  if (existsSync(configPath)) return;
  withFileLock(join(dataDir, "config.lock"), () => {
    if (existsSync(configPath)) return;
    mkdirSync(dataDir, { recursive: true, mode: 0o700 });
    writeFileSync(configPath, JSON.stringify(DEFAULT_DSH_CONFIG, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  });
}

export function getDshDashboardState(dataDir: string, lastHealthCheck?: HealthCheckResult): DashboardState {
  ensureDshConfig(dataDir);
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
}

export function buildDshSystemPrompt(dataDir: string): string {
  const state = getDshDashboardState(dataDir);
  const r = state.env.roles;
  return [
    "【多模型协同团队（DSH 原生插件）】",
    "你是当前会话的项目总管，可通过原生工具调度用户在「设置 → 多模型协同」中配置的外部 AI 团队：",
    `- 架构军师（ask_advisor）：当前主力 ${r.advisor.activeMemberName ?? "未配置"}（${r.advisor.capabilityMode}）。遇到重大架构选型、复杂方案设计时，自己拟定方案的同时调用 ask_advisor 背靠背获取第二意见（只传用户原话和客观背景，不传你的草稿），核实合并后交用户拍板。`,
    `- 执行工程师（delegate_work）：当前主力 ${r.worker.activeMemberName ?? "未配置"}（${r.worker.capabilityMode}）。仅将接口定死、独立的成块后端/算法/排查任务派给它；若返回 suggest 说明为纯 API 建议未改文件，由你核实后落地并跑测试。`,
    `- 代码审查员（review_changes）：当前主力 ${r.reviewer.activeMemberName ?? "未配置"}（${r.reviewer.capabilityMode}）。中大型改动提交前调用做分级审查（PASS/BLOCK，最多 2 轮，涉及金额/权限/删数据/发外部消息传 deep: true）。`,
    "- 查看阵容：调用 get_team_status。",
  ].join("\n");
}

interface DshExecContext {
  signal?: AbortSignal;
  agent?: { session?: { header?: { cwd?: string } } };
}

export interface DshToolDef {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  output: {
    schema: Record<string, unknown>;
    render: (args: Record<string, unknown>, value: Record<string, unknown>) => Array<{ type: "text"; text: string }>;
  };
  timeoutMs: number;
  execute: (args: Record<string, unknown>, exec?: DshExecContext) => Promise<Record<string, unknown>>;
}

const RUN_OUTPUT_SCHEMA = {
  type: "object",
  properties: {
    status: { type: "string" },
    roleId: { type: "string" },
    memberId: { type: "string" },
    provider: { type: "string" },
    model: { type: "string" },
    capabilityMode: { type: "string" },
    sessionId: { type: "string" },
    verdict: { type: "string" },
    output: { type: "string" },
  },
  required: ["status", "output"],
  additionalProperties: false,
};

function renderRunText(_args: Record<string, unknown>, value: Record<string, unknown>): Array<{ type: "text"; text: string }> {
  return [{ type: "text", text: String(value.output ?? "") }];
}

function packRunResult(res: { record: { status: string; roleId?: string; memberId?: string; provider: string; model: string; capabilityMode?: string; sessionId?: string; verdict?: string }; output: string }) {
  const out: Record<string, unknown> = {
    status: res.record.status,
    provider: res.record.provider,
    model: res.record.model,
    output: res.output,
  };
  if (res.record.roleId) out.roleId = res.record.roleId;
  if (res.record.memberId) out.memberId = res.record.memberId;
  if (res.record.capabilityMode) out.capabilityMode = res.record.capabilityMode;
  if (res.record.sessionId) out.sessionId = res.record.sessionId;
  if (res.record.verdict) out.verdict = res.record.verdict;
  return redactStructured(out);
}

export function buildDshTools(dataDir: string): DshToolDef[] {
  const resolveCwd = (explicit: unknown, exec?: DshExecContext) => {
    if (typeof explicit === "string" && explicit.trim()) return explicit.trim();
    return exec?.agent?.session?.header?.cwd || process.cwd();
  };

  return [
    {
      name: "ask_advisor",
      description: "请架构军师背靠背独立规划方案、挑逻辑漏洞或润色文案（严格只读，不修改文件）。",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string", description: "任务描述（做大方案时仅传用户原话和客观背景，不传你的草稿）" },
          workdir: { type: "string", description: "可选：要只读查看的项目目录，省略则按当前会话目录或纯文本运行" },
          role: { type: "string", enum: ["plan", "review-logic", "copy"], description: "任务类型：plan / review-logic / copy" },
          memberId: { type: "string", description: "可选：显式指定某个 AI 成员 ID" },
          model: { type: "string", description: "可选：临时覆盖模型名" },
          timeoutSec: { type: "integer", description: "可选：超时秒数（0 表示不限时）" },
        },
        required: ["task"],
        additionalProperties: false,
      },
      output: { schema: RUN_OUTPUT_SCHEMA, render: renderRunText },
      timeoutMs: 1_800_000,
      async execute(args, exec) {
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        const res = await runAdvisor({
          config,
          dataDir,
          providers,
          task: String(args.task ?? ""),
          workdir: typeof args.workdir === "string" && args.workdir.trim() ? args.workdir.trim() : undefined,
          role: args.role as "plan" | "review-logic" | "copy" | undefined,
          memberId: typeof args.memberId === "string" ? args.memberId : undefined,
          model: typeof args.model === "string" ? args.model : undefined,
          timeoutSec: typeof args.timeoutSec === "number" ? args.timeoutSec : undefined,
          signal: exec?.signal,
        });
        return packRunResult(res);
      },
    },
    {
      name: "delegate_work",
      description: "派发接口定死的独立后端/算法/排查任务给执行员（Codex CLI 使用沙箱，纯 API 成员返回 suggest 建议不改文件）。",
      parameters: {
        type: "object",
        properties: {
          task: { type: "string", description: "完整任务说明（含接口定义、验收标准和不可修改范围）" },
          workdir: { type: "string", description: "项目目录（省略则默认使用当前会话工作目录）" },
          memberId: { type: "string", description: "可选：显式指定某个 AI 成员 ID" },
          resumeSessionId: { type: "string", description: "可选：续接上次 Codex 会话 ID" },
          worktree: { type: "boolean", description: "可选：是否在隔离 Git worktree 中执行" },
          readonly: { type: "boolean", description: "可选：只读排查模式" },
          model: { type: "string", description: "可选：临时覆盖模型名" },
          effort: { type: "string", enum: ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"] },
          skipGitCheck: { type: "boolean" },
          timeoutSec: { type: "integer" },
        },
        required: ["task"],
        additionalProperties: false,
      },
      output: { schema: RUN_OUTPUT_SCHEMA, render: renderRunText },
      timeoutMs: 1_800_000,
      async execute(args, exec) {
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        const res = await runWorker({
          config,
          dataDir,
          providers,
          workdir: resolveCwd(args.workdir, exec),
          task: String(args.task ?? ""),
          memberId: typeof args.memberId === "string" ? args.memberId : undefined,
          resumeSessionId: typeof args.resumeSessionId === "string" ? args.resumeSessionId : undefined,
          worktree: typeof args.worktree === "boolean" ? args.worktree : undefined,
          readonly: typeof args.readonly === "boolean" ? args.readonly : undefined,
          model: typeof args.model === "string" ? args.model : undefined,
          effort: args.effort as PluginConfig["members"][number]["effort"],
          skipGitCheck: typeof args.skipGitCheck === "boolean" ? args.skipGitCheck : undefined,
          timeoutSec: typeof args.timeoutSec === "number" ? args.timeoutSec : undefined,
          signal: exec?.signal,
        });
        return packRunResult(res);
      },
    },
    {
      name: "review_changes",
      description: "只读分级代码审查（支持 Codex 沙箱和纯 API 脱敏 Diff 审查），返回 VERDICT: PASS 或 BLOCK。",
      parameters: {
        type: "object",
        properties: {
          repoDir: { type: "string", description: "Git 仓库目录（省略则默认使用当前会话工作目录）" },
          base: { type: "string", description: "可选：相对基准分支名（如 main）" },
          commit: { type: "string", description: "可选：指定 commit SHA" },
          deep: { type: "boolean", description: "涉及金额/权限/删数据/发外部消息时传 true 升至高危深审档位" },
          round: { type: "integer", description: "当前审查轮次（1 或 2）" },
          context: { type: "string", description: "补充改动背景或审查重点" },
          memberId: { type: "string" },
          model: { type: "string" },
          timeoutSec: { type: "integer" },
        },
        required: [],
        additionalProperties: false,
      },
      output: { schema: RUN_OUTPUT_SCHEMA, render: renderRunText },
      timeoutMs: 1_800_000,
      async execute(args, exec) {
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        const res = await runReviewer({
          config,
          dataDir,
          providers,
          repoDir: resolveCwd(args.repoDir, exec),
          base: typeof args.base === "string" ? args.base : undefined,
          commit: typeof args.commit === "string" ? args.commit : undefined,
          deep: typeof args.deep === "boolean" ? args.deep : undefined,
          round: typeof args.round === "number" ? args.round : undefined,
          context: typeof args.context === "string" ? args.context : undefined,
          memberId: typeof args.memberId === "string" ? args.memberId : undefined,
          model: typeof args.model === "string" ? args.model : undefined,
          timeoutSec: typeof args.timeoutSec === "number" ? args.timeoutSec : undefined,
          signal: exec?.signal,
        });
        return packRunResult(res);
      },
    },
    {
      name: "get_team_status",
      description: "查看当前 DSH 多模型协同团队各岗位的主力成员、能力模式与配置状态。",
      parameters: {
        type: "object",
        properties: {},
        required: [],
        additionalProperties: false,
      },
      output: {
        schema: {
          type: "object",
          properties: {
            summary: { type: "string" },
            dataDir: { type: "string" },
          },
          required: ["summary", "dataDir"],
          additionalProperties: false,
        },
        render(_args, value) {
          return [{ type: "text", text: String(value.summary ?? "") }];
        },
      },
      timeoutMs: 30_000,
      async execute() {
        const state = getDshDashboardState(dataDir);
        const summary = Object.values(state.env.roles)
          .map(r => `${r.roleId}: ${r.activeMemberName ?? "未配置"}（${r.capabilityMode}，${r.activeModel ?? "-"}）`)
          .join(" | ");
        return { summary, dataDir };
      },
    },
  ];
}

interface ConnectionService {
  isTrusted?: (req: IncomingMessage) => boolean;
  requestRejection?: (req: IncomingMessage) => number | boolean | null | undefined;
}

interface DshWebPeer {
  signal?: AbortSignal;
}

function isLoopbackHost(req: IncomingMessage): boolean {
  const host = String(req.headers?.host ?? "").toLowerCase().trim();
  if (!host) return false;
  const h = host.startsWith("[") ? host.slice(0, host.indexOf("]") + 1) : host.split(":")[0];
  return h === "127.0.0.1" || h === "localhost" || h === "[::1]" || h === "::1";
}

function sendJson(res: ServerResponse, status: number, payload: unknown) {
  const body = JSON.stringify(redactStructured(payload));
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

async function readJsonBody(req: IncomingMessage, maxBytes = MAX_BODY_BYTES): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      const err = new Error("请求体过大") as Error & { statusCode?: number };
      err.statusCode = 413;
      throw err;
    }
    chunks.push(buf);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  const parsed = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const err = new Error("请求体必须为 JSON 对象") as Error & { statusCode?: number };
    err.statusCode = 400;
    throw err;
  }
  return parsed as Record<string, unknown>;
}

export function createDshApiHandler(
  dataDir: string,
  getConnection: () => ConnectionService | undefined,
  opts: { cliLogin?: ReturnType<typeof createCliLoginManager> } = {},
) {
  let lastHealthCheck: HealthCheckResult | undefined;
  const cliLogin = opts.cliLogin ?? createCliLoginManager(dataDir);

  function checkTrust(req: IncomingMessage, res: ServerResponse, peer?: DshWebPeer): boolean {
    const conn = getConnection();
    const hostAllowed = isLoopbackHost(req) || (typeof conn?.isTrusted === "function" && conn.isTrusted(req) === true);
    if (!hostAllowed) {
      sendJson(res, 403, { ok: false, error: "不受信任的访问来源" });
      return false;
    }
    // 1. 新版 DSH (v44+)：webServer 原生 auth: "required" 校验通过后传入已认证 peer
    if (peer !== undefined) {
      if (peer.signal?.aborted) {
        sendJson(res, 401, { ok: false, error: "会话已过期或未授权" });
        return false;
      }
      return true;
    }
    // 2. 老版 DSH：回退到 connection.requestRejection
    if (conn && typeof conn.requestRejection === "function") {
      try {
        const rej = conn.requestRejection(req);
        if (rej !== undefined && rej !== null && rej !== false) {
          sendJson(res, typeof rej === "number" ? rej : 403, { ok: false, error: "未授权访问" });
          return false;
        }
        return true;
      } catch {
        sendJson(res, 503, { ok: false, error: "信任栅栏校验异常，已拒绝访问" });
        return false;
      }
    }
    // 3. 两者均缺失时按 fail-closed 拒绝访问
    sendJson(res, 503, { ok: false, error: "信任栅栏不可用，已按 fail-closed 拒绝访问" });
    return false;
  }

  return async function handleApi(req: IncomingMessage, res: ServerResponse, peer?: DshWebPeer): Promise<void> {
    if (!checkTrust(req, res, peer)) return;
    const url = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = url.pathname;
    const method = (req.method || "GET").toUpperCase();

    try {
      getVaultBackendInfo(dataDir);
      if (pathname === `${API_PREFIX}/state`) {
        if (method !== "GET") { sendJson(res, 405, { ok: false, error: "仅支持 GET" }); return; }
        sendJson(res, 200, { ok: true, state: getDshDashboardState(dataDir, lastHealthCheck) });
        return;
      }

      if (pathname === `${API_PREFIX}/config`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        const body = await readJsonBody(req);
        ensureDshConfig(dataDir);
        const expectedRevision = typeof body.expectedRevision === "string" ? body.expectedRevision : undefined;
        saveConfig(dataDir, body.config, { expectedRevision, allowPrivileged: false });
        lastHealthCheck = undefined;
        sendJson(res, 200, { ok: true, state: getDshDashboardState(dataDir, lastHealthCheck) });
        return;
      }

      if (pathname === `${API_PREFIX}/preset`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        const body = await readJsonBody(req);
        const presetId = body.presetId as TeamPresetId;
        if (!VALID_PRESETS.has(presetId)) {
          sendJson(res, 400, { ok: false, error: "无效的团队套餐 ID" });
          return;
        }
        ensureDshConfig(dataDir);
        const expectedRevision = typeof body.expectedRevision === "string" ? body.expectedRevision : undefined;
        applyTeamPreset(dataDir, presetId, expectedRevision);
        lastHealthCheck = undefined;
        sendJson(res, 200, { ok: true, state: getDshDashboardState(dataDir, lastHealthCheck) });
        return;
      }

      if (pathname === `${API_PREFIX}/probe-member`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        const body = await readJsonBody(req);
        const memberId = typeof body.memberId === "string" ? body.memberId.trim() : "";
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        if (!memberId || !config.members.some(m => m.id === memberId)) {
          sendJson(res, 404, { ok: false, error: "找不到指定成员" });
          return;
        }
        const providers = loadProviderCatalog(dataDir);
        const item = await probeSingleMember(config, dataDir, providers, memberId);
        sendJson(res, 200, { ok: true, item });
        return;
      }

      if (pathname === `${API_PREFIX}/health`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        lastHealthCheck = await runHealthCheck(config, dataDir, providers);
        sendJson(res, 200, { ok: true, result: lastHealthCheck });
        return;
      }

      if (pathname === `${API_PREFIX}/run`) {
        if (method !== "GET") { sendJson(res, 405, { ok: false, error: "仅支持 GET" }); return; }
        const id = url.searchParams.get("id") || "";
        ensureDshConfig(dataDir);
        const redact = loadConfig(dataDir).security.redactSecrets;
        const detail = getRunDetail(dataDir, id, redact);
        if (!detail) { sendJson(res, 404, { ok: false, error: "未找到该运行记录" }); return; }
        sendJson(res, 200, { ok: true, detail });
        return;
      }

      if (pathname === `${API_PREFIX}/clear-history`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        const body = await readJsonBody(req);
        if (body.confirm !== true) {
          sendJson(res, 400, { ok: false, error: "请显式传入 confirm: true 后再清空历史" });
          return;
        }
        clearHistory(dataDir);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (pathname === `${API_PREFIX}/discover`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        emptyInput.parse(await readJsonBody(req, MAX_WRITE_BYTES));
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        const discovery = await discoverLocalSubscriptions(dataDir, config, providers);
        sendJson(res, 200, { ok: true, discovery, state: getDshDashboardState(dataDir, lastHealthCheck) });
        return;
      }

      if (pathname === `${API_PREFIX}/secret`) {
        if (method === "POST") {
          const { envName, value } = secretSetInput.parse(await readJsonBody(req, MAX_WRITE_BYTES));
          setSecret(dataDir, envName, value);
          lastHealthCheck = undefined;
          sendJson(res, 200, {
            ok: true,
            envName,
            source: getSecretSource(dataDir, envName),
            state: getDshDashboardState(dataDir, lastHealthCheck),
          });
          return;
        }
        if (method === "DELETE") {
          const { envName } = secretNameInput.parse(await readJsonBody(req, MAX_WRITE_BYTES));
          deleteSecret(dataDir, envName);
          lastHealthCheck = undefined;
          sendJson(res, 200, {
            ok: true,
            envName,
            source: getSecretSource(dataDir, envName),
            state: getDshDashboardState(dataDir, lastHealthCheck),
          });
          return;
        }
        sendJson(res, 405, { ok: false, error: "仅支持 POST 或 DELETE" });
        return;
      }

      if (pathname === `${API_PREFIX}/provider`) {
        if (method === "POST") {
          const body = await readJsonBody(req, MAX_WRITE_BYTES);
          const saved = saveSubscriptionRelay(dataDir, body);
          lastHealthCheck = undefined;
          sendJson(res, 200, {
            ok: true,
            providerId: saved.id,
            state: getDshDashboardState(dataDir, lastHealthCheck),
          });
          return;
        }
        if (method === "DELETE") {
          const { id } = providerIdInput.parse(await readJsonBody(req, MAX_WRITE_BYTES));
          removeLocalProvider(dataDir, id);
          lastHealthCheck = undefined;
          sendJson(res, 200, {
            ok: true,
            id,
            state: getDshDashboardState(dataDir, lastHealthCheck),
          });
          return;
        }
        sendJson(res, 405, { ok: false, error: "仅支持 POST 或 DELETE" });
        return;
      }

      if (pathname === `${API_PREFIX}/cli-login`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        const { providerId } = cliLoginInput.parse(await readJsonBody(req, MAX_LOGIN_BYTES));
        const login = await cliLogin.start(providerId);
        sendJson(res, 200, { ok: true, login, state: getDshDashboardState(dataDir, lastHealthCheck) });
        return;
      }

      if (pathname === `${API_PREFIX}/cli-login-status`) {
        if (method !== "POST") { sendJson(res, 405, { ok: false, error: "仅支持 POST" }); return; }
        emptyInput.parse(await readJsonBody(req, MAX_LOGIN_BYTES));
        const login = cliLogin.getStatus();
        ensureDshConfig(dataDir);
        const config = loadConfig(dataDir);
        const providers = loadProviderCatalog(dataDir);
        const discovery = login.status === "succeeded" || login.status === "opened_terminal"
          ? await discoverLocalSubscriptions(dataDir, config, providers)
          : undefined;
        sendJson(res, 200, {
          ok: true,
          login,
          state: getDshDashboardState(dataDir, lastHealthCheck),
          ...(discovery ? { discovery } : {}),
        });
        return;
      }

      sendJson(res, 404, { ok: false, error: "未知接口路径" });
    } catch (error) {
      if (error instanceof CliLoginBusyError) {
        sendJson(res, 409, { ok: false, error: error.message });
        return;
      }
      const isSensitiveRoute = pathname === `${API_PREFIX}/secret` || pathname === `${API_PREFIX}/provider`;
      const status = (error as { statusCode?: number }).statusCode || (error instanceof SyntaxError ? 400 : 400);
      const message = isSensitiveRoute
        ? "凭据或中转配置校验失败，请检查地址、唯一 ID 及变量名格式"
        : redactSecrets(error instanceof Error ? error.message : String(error));
      sendJson(res, status, { ok: false, error: message });
    }
  };
}

// 宽松类型兼容 Cordis Context，不强绑定特定版本类型包
interface CordisContext {
  connection?: ConnectionService;
  get?: (name: string) => unknown;
  effect?: (cb: () => void | (() => void), label?: string) => void;
  inject?: (deps: string[], cb: (subCtx: Record<string, any>) => void) => void;
}

export function apply(ctx: CordisContext) {
  const dataDir = resolveDshDataDir();
  ensureDshConfig(dataDir);

  // Cordis v4 严格禁止在未 inject 的根 ctx 上直接访问 ctx.connection，只能通过 ctx.inject(["connection"]) 获取
  let liveConnection: ConnectionService | undefined;

  ctx.inject?.(["connection"], (connCtx) => {
    liveConnection = connCtx.connection;
    return () => {
      if (liveConnection === connCtx.connection) liveConnection = undefined;
    };
  });

  ctx.inject?.(["webServer"], (webCtx) => {
    const cliLogin = createCliLoginManager(dataDir);
    webCtx.effect?.(() => () => cliLogin.dispose(), "dsh-multi-model-team: cli-login cleanup");
    const handler = createDshApiHandler(dataDir, () => liveConnection, { cliLogin });
    const paths = [
      `${API_PREFIX}/state`,
      `${API_PREFIX}/config`,
      `${API_PREFIX}/preset`,
      `${API_PREFIX}/probe-member`,
      `${API_PREFIX}/health`,
      `${API_PREFIX}/run`,
      `${API_PREFIX}/clear-history`,
      `${API_PREFIX}/discover`,
      `${API_PREFIX}/secret`,
      `${API_PREFIX}/provider`,
      `${API_PREFIX}/cli-login`,
      `${API_PREFIX}/cli-login-status`,
    ];
    for (const p of paths) {
      webCtx.effect?.(
        () => webCtx.webServer.register({ kind: "exact", path: p, auth: "required", handler }),
        `dsh-multi-model-team: ${p}`,
      );
    }
  });

  ctx.inject?.(["tools"], (toolsCtx) => {
    for (const def of buildDshTools(dataDir)) {
      toolsCtx.effect?.(
        () => toolsCtx.tools.register(def),
        `dsh-multi-model-team: tool ${def.name}`,
      );
    }
  });

  ctx.inject?.(["systemPrompt"], (promptCtx) => {
    promptCtx.effect?.(
      () =>
        promptCtx.systemPrompt.context({
          name: "dsh-multi-model-team:rules",
          order: 62,
          text: () => buildDshSystemPrompt(dataDir),
        }),
      "dsh-multi-model-team: systemPrompt",
    );
  });
}

export default { name, apply };
