import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { EffortLevel, SandboxMode } from "../../shared/types.js";
import { effortSchema, modelSchema } from "../config.js";
import { runSubprocess, systemProgram } from "../runner.js";
import { redactSecrets, SENSITIVE_ENV_VARS } from "../security.js";
import { resolveSecret } from "../secrets.js";
import { failure, type Outcome } from "./common.js";

const validSession = /^[\w][\w.-]{0,127}$/;

const childKeys = [
  "PATH", "HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "SystemRoot", "WINDIR", "COMSPEC", "PATHEXT",
  "TEMP", "TMP", "TMPDIR", "USER", "USERNAME", "LANG", "LC_ALL", "TERM", "XDG_CONFIG_HOME", "XDG_RUNTIME_DIR",
  "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy", "SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS",
];

export function buildChildEnv(allowedSecretKeys: string[], extra: Record<string, string> = {}) {
  const env: Record<string, string> = { PYTHONIOENCODING: "utf-8" };
  for (const name of [...childKeys, ...allowedSecretKeys]) {
    const value = process.env[name];
    if (value !== undefined) env[name] = value;
  }
  for (const [name, value] of Object.entries(extra)) {
    if ((SENSITIVE_ENV_VARS.includes(name.toUpperCase()) || /_(?:KEY|TOKEN|SECRET|PASSWORD)$/i.test(name))
        && !allowedSecretKeys.includes(name)) continue;
    env[name] = value;
  }
  return env;
}

function cliEnv(dataDir: string | undefined, keys: string[], extra: Record<string, string> = {}) {
  const env = buildChildEnv(keys, extra);
  if (dataDir) for (const name of keys) {
    const value = resolveSecret(dataDir, name);
    if (value) env[name] = value;
  }
  return env;
}

export function extractCodexSessionId(jsonl: string): string | null {
  for (const line of jsonl.split(/\r?\n/)) {
    let id: unknown;
    try {
      const event = JSON.parse(line);
      id = event.thread_id ?? event.session_id ?? event.sessionId ?? event.SESSION_ID
        ?? (event.type === "session_meta" ? event.payload?.id : undefined);
    } catch {
      id = line.match(/^\s*SESSION_ID\s*[:=]\s*([\w.-]+)\s*$/i)?.[1];
    }
    if (typeof id === "string" && validSession.test(id)) return id;
  }
  return null;
}

/**
 * 严格只解析最后一个非空行的 VERDICT 结论，避免正文引用示例 `VERDICT: PASS` / `VERDICT: BLOCK` 造成误判。
 */
export function parseReviewVerdict(text: string): "PASS" | "BLOCK" | undefined {
  const lines = text.split(/\r?\n/);
  for (let i = lines.length - 1; i >= 0; i--) {
    let line = lines[i].trim();
    if (!line) continue;
    // 仅剥离成对的外层 Markdown 强调或行内代码包裹（如 **VERDICT: PASS** 或 `VERDICT: BLOCK`）
    while (
      (line.startsWith("**") && line.endsWith("**") && line.length > 4) ||
      (line.startsWith("__") && line.endsWith("__") && line.length > 4) ||
      (line.startsWith("`") && line.endsWith("`") && line.length > 2) ||
      (line.startsWith("*") && line.endsWith("*") && line.length > 2)
    ) {
      const cut = line.startsWith("**") || line.startsWith("__") ? 2 : 1;
      line = line.slice(cut, -cut).trim();
    }
    const match = line.match(/^VERDICT\s*[:：]\s*(PASS|BLOCK)[.。!！]?$/i);
    if (!match) return undefined;
    return match[1].toUpperCase() as "PASS" | "BLOCK";
  }
  return undefined;
}

function lastMessage(jsonl: string): string {
  let text = "";
  for (const line of jsonl.split(/\r?\n/)) {
    try {
      const event = JSON.parse(line);
      if (event.type === "item.completed" && event.item?.type === "agent_message" && typeof event.item.text === "string") {
        text = event.item.text;
      }
    } catch { /* Ignore non-event CLI banners. */ }
  }
  return text;
}

interface CodexCall {
  dataDir?: string;
  command: string;
  cwd: string;
  prompt: string;
  model: string;
  effort: EffortLevel;
  timeoutSec: number;
  readonly?: boolean;
  worktree?: boolean;
  resumeSessionId?: string;
  skipGitCheck?: boolean;
  review?: { base?: string; commit?: string };
  health?: boolean;
  disableSelfMcp?: boolean;
  signal?: AbortSignal;
}

/** 仅当 Codex config.toml 中确实注册了 multi-model-team 时才返回 true，避免对未安装该 MCP 的用户构造不完整配置表触发 invalid transport */
export function hasCodexSelfMcpConfig(env: NodeJS.ProcessEnv = process.env): boolean {
  if (env.M3T_HOST?.trim().toLowerCase() !== "codex") return false;
  const codexHome = env.CODEX_HOME?.trim() || join(homedir(), ".codex");
  const configPath = join(codexHome, "config.toml");
  if (!existsSync(configPath)) return false;
  try {
    const raw = readFileSync(configPath, "utf8");
    return /^\s*\[\s*mcp_servers\s*\.\s*(?:"multi-model-team"|'multi-model-team'|multi-model-team)\s*\]/m.test(raw);
  } catch {
    return false;
  }
}

export function buildCodexArgs(call: Pick<CodexCall, "readonly" | "worktree" | "resumeSessionId" | "skipGitCheck"
  | "model" | "effort" | "review" | "health" | "disableSelfMcp">, outputFile?: string): string[] {
  if (call.resumeSessionId !== undefined && call.worktree) {
    throw new Error("resumeSessionId 和 worktree 不能同时指定");
  }
  const sandbox: SandboxMode = call.readonly || call.review || call.health ? "read-only" : "workspace-write";
  const args = ["exec", "-s", sandbox];
  if (call.review) {
    const { base, commit } = call.review;
    if (base && commit) throw new Error("base 和 commit 不能同时指定");
    if (base && !/^[\w][\w./@+-]*$/.test(base)) throw new Error("无效的基准分支");
    if (commit && !/^[a-f0-9]{4,64}$/i.test(commit)) throw new Error("无效的提交哈希");
    args.push("review", ...(base ? ["--base", base] : commit ? ["--commit", commit] : ["--uncommitted"]));
  } else if (call.resumeSessionId !== undefined) {
    if (!validSession.test(call.resumeSessionId) || redactSecrets(call.resumeSessionId) !== call.resumeSessionId) {
      throw new Error("无效的会话 ID");
    }
    args.push("resume", call.resumeSessionId);
  }
  if (call.worktree) args.push("--worktree");
  if (call.skipGitCheck) args.push("--skip-git-repo-check");
  if (call.health) args.push("--ephemeral");
  args.push(
    "-m",
    modelSchema.parse(call.model),
    "-c",
    "model_reasoning_effort=" + effortSchema.parse(call.effort),
    "-c",
    'approval_policy="never"',
    ...(call.disableSelfMcp ? ["-c", "mcp_servers.multi-model-team.enabled=false"] : []),
    "--json",
  );
  if (outputFile) args.push("-o", outputFile);
  args.push("-");
  return args;
}

export async function codex(call: CodexCall): Promise<Outcome> {
  const { command, cwd, model, prompt, timeoutSec, signal } = call;
  const temp = call.health ? undefined : mkdtempSync(join(tmpdir(), "m3t-"));
  const outputFile = temp && join(temp, "result.txt");
  try {
    const disableSelfMcp = call.disableSelfMcp ?? hasCodexSelfMcpConfig();
    const args = buildCodexArgs({ ...call, disableSelfMcp }, outputFile);
    const parentDepth = Number.parseInt(process.env.M3T_DEPTH ?? "0", 10);
    const nextDepth = Number.isFinite(parentDepth) && parentDepth >= 0 ? parentDepth + 1 : 1;
    const result = await runSubprocess({
      command,
      args,
      cwd,
      stdin: prompt,
      timeoutSec,
      signal,
      minimalEnv: true,
      env: cliEnv(call.dataDir, ["CODEX_API_KEY", "OPENAI_API_KEY"], {
        M3T_DEPTH: String(nextDepth), M3T_CHILD: "1",
        ...(process.env.CODEX_HOME?.trim() && { CODEX_HOME: resolve(process.env.CODEX_HOME.trim()) }),
      }),
    });
    const sessionId = extractCodexSessionId(result.stdout) ?? call.resumeSessionId;
    if (result.aborted) return { ...failure("codex", model, "Codex 执行已取消", true), sessionId };
    if (result.timedOut) return { ...failure("codex", model, "Codex 执行超时", true), sessionId };
    if (result.exitCode !== 0) {
      return {
        ...failure("codex", model, result.stderr.trim() || "Codex 执行失败，请检查登录、模型与权限"),
        sessionId, exitCode: result.exitCode,
      };
    }
    let output = "";
    if (outputFile) {
      try { output = readFileSync(outputFile, "utf8").trim(); }
      catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
    }
    output ||= lastMessage(result.stdout);
    if (!output) return { ...failure("codex", model, "Codex 未返回最终回执"), sessionId };
    return { provider: "codex", model, status: "ok", exitCode: 0, output, sessionId };
  } finally {
    if (temp) rmSync(temp, { recursive: true, force: true });
  }
}

export function resolveClipboardCommands(): string[][] {
  if (process.platform === "win32") {
    return [[systemProgram("clip.exe")]];
  }
  if (process.platform === "darwin") {
    return [["/usr/bin/pbcopy"]];
  }
  const linuxCandidates: string[][] = [];
  if (existsSync("/usr/bin/wl-copy")) linuxCandidates.push(["/usr/bin/wl-copy"]);
  if (existsSync("/usr/bin/xclip")) linuxCandidates.push(["/usr/bin/xclip", "-selection", "clipboard"]);
  return linuxCandidates;
}

export async function copyPacket(packet: string, signal?: AbortSignal, timeoutSec = 5) {
  const effectiveTimeout = timeoutSec > 0 ? Math.min(5, timeoutSec) : 5;
  for (const [command, ...args] of resolveClipboardCommands()) {
    if (signal?.aborted) return false;
    try {
      const result = await runSubprocess({
        command, args, stdin: packet, timeoutSec: effectiveTimeout, minimalEnv: true, signal,
      });
      if (result.exitCode === 0) return true;
      if (result.timedOut) return false;
    } catch { /* Always return a manually copyable packet. */ }
  }
  return false;
}

export function isModelUnsupportedError(text: string): boolean {
  return /model_not_found|model\s+not\s+exist|\bmodel\b[^\r\n]{0,80}\b(?:does not exist|not found|not supported|is unsupported|unsupported|unknown)|(?:unknown|unsupported)\s+model|supported\s+(?:api\s+)?model\s+names/i.test(text);
}

interface ClaudeCall {
  dataDir?: string;
  command: string;
  cwd?: string;
  model: string;
  apiModel?: string;
  system: string;
  task: string;
  timeoutSec: number;
  signal?: AbortSignal;
  health?: boolean;
}

export async function claude(call: ClaudeCall): Promise<Outcome> {
  const { command, cwd, system, task, timeoutSec, signal, health, apiModel } = call;
  const start = Date.now();
  let model = call.model;
  while (true) {
    const remaining = timeoutSec > 0 ? timeoutSec - (Date.now() - start) / 1000 : 0;
    if (timeoutSec > 0 && remaining <= 0) return failure("claude-code", model, "Claude 请求超时", true);
    const args = [
      "-p", "--safe-mode", "--tools", cwd && !health ? "Read,Glob,Grep" : "",
      "--disallowedTools", "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch",
      "--append-system-prompt", system, "--model", modelSchema.parse(model),
    ];
    if (health) args.push("--effort", "low", "--no-session-persistence");
    const deepseek = /^deepseek/i.test(call.model);
    // B3 彻底修复：Claude Code 成员默认严格走官方会员订阅 OAuth（含 Windows/Linux .credentials.json 与 macOS 钥匙串），
    // 绝不向 `claude -p` 自动注入按量付费的 ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN，杜绝按量 API 误扣费。
    const keys = deepseek ? ["DEEPSEEK_API_KEY"] : [];
    const result = await runSubprocess({
      command, args, stdin: task, cwd, timeoutSec: remaining, signal, minimalEnv: true,
      env: cliEnv(call.dataDir, keys, {
        ...(process.env.CLAUDE_CONFIG_DIR?.trim() && { CLAUDE_CONFIG_DIR: resolve(process.env.CLAUDE_CONFIG_DIR.trim()) }),
      }),
    });
    if (result.aborted || result.timedOut) {
      return failure("claude-code", model, result.aborted ? "Claude 请求已取消" : "Claude 请求超时", true);
    }
    if (result.exitCode === 0 && result.stdout.trim()) {
      return { provider: "claude-code", model, status: "ok", exitCode: 0, output: result.stdout.trim() };
    }
    if (result.exitCode !== 0 && apiModel && model !== apiModel &&
        isModelUnsupportedError(result.stderr + "\n" + result.stdout)) {
      model = apiModel;
      continue;
    }
    return {
      ...failure("claude-code", model, result.stderr.trim() || "Claude 没有返回有效内容"),
      exitCode: result.exitCode || 1,
    };
  }
}

interface GeminiCall {
  dataDir?: string;
  command: string;
  cwd?: string;
  model: string;
  prompt: string;
  timeoutSec: number;
  signal?: AbortSignal;
}

export async function gemini(call: GeminiCall): Promise<Outcome> {
  const { command, cwd, timeoutSec, signal } = call;
  const model = modelSchema.parse(call.model);
  const fail = (message: string, timedOut = false) => failure("gemini-cli", model, redactSecrets(message), timedOut);
  if (signal?.aborted) return fail("Gemini 请求已取消", true);
  const temp = mkdtempSync(join(tmpdir(), "m3t-gemini-"));
  try {
    const settings = join(temp, "settings.json");
    writeFileSync(settings, JSON.stringify({
      tools: { core: ["read_file", "list_directory", "glob", "search_file_content"] },
      admin: { mcp: { enabled: false }, extensions: { enabled: false }, skills: { enabled: false } },
      hooksConfig: { enabled: false }, security: { disableYoloMode: true }, advanced: { ignoreLocalEnv: true },
    }), { flag: "wx", mode: 0o600 });
    const result = await runSubprocess({
      command, args: ["-m", model, "--output-format", "json"], stdin: call.prompt,
      cwd: cwd ?? temp, timeoutSec, signal, minimalEnv: true,
      env: cliEnv(call.dataDir, ["GEMINI_API_KEY"], {
        GEMINI_CLI_SYSTEM_SETTINGS_PATH: settings,
        ...(process.env.GEMINI_CLI_HOME?.trim() && { GEMINI_CLI_HOME: resolve(process.env.GEMINI_CLI_HOME.trim()) }),
      }),
    });
    if (result.aborted || signal?.aborted) return fail("Gemini 请求已取消", true);
    if (result.timedOut) return fail("Gemini 请求超时", true);
    if (result.exitCode !== 0) return { ...fail(result.stderr.trim() || "Gemini 执行失败"), exitCode: result.exitCode };
    let output = result.stdout.trim();
    try {
      const parsed = JSON.parse(output);
      output = typeof parsed?.response === "string" ? parsed.response.trim() : "";
    } catch { /* Older clients may return plain text. */ }
    if (!output) return fail("Gemini 没有返回有效内容");
    return { provider: "gemini-cli", model, status: "ok", exitCode: 0, output: redactSecrets(output) };
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
}
