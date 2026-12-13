import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { EffortLevel, SandboxMode } from "../../shared/types.js";
import { effortSchema, modelSchema } from "../config.js";
import { runSubprocess, systemProgram } from "../runner.js";
import { redactSecrets } from "../security.js";
import { failure, type Outcome } from "./common.js";

const validSession = /^[\w][\w.-]{0,127}$/;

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
      env: { M3T_DEPTH: String(nextDepth), M3T_CHILD: "1" },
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
    const result = await runSubprocess({ command, args, stdin: task, cwd, timeoutSec: remaining, signal });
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
