import { spawn, type ChildProcess, type SpawnOptions } from "node:child_process";
import { homedir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { StringDecoder } from "node:string_decoder";
import { stripVTControlCharacters } from "node:util";
import { z } from "zod";
import { findCliBinaries } from "./envprobe.js";
import { buildMinimalEnv, killTree, systemProgram } from "./runner.js";
import { safeSetting } from "./security.js";

export const cliLoginProvider = z.enum(["codex-cli", "claude-code", "gemini-cli"]);
export type CliLoginProviderId = z.infer<typeof cliLoginProvider>;

export interface CliLoginStatus {
  status: "idle" | "running" | "succeeded" | "failed" | "opened_terminal";
  providerId: CliLoginProviderId | null;
  startedAt: string | null;
  finishedAt: string | null;
  message: string;
  verificationUrl?: string;
}

interface LoginOptions {
  spawnFn?: (command: string, args: string[], options: SpawnOptions) => ChildProcess;
  findBinaries?: (dataDir: string) => Partial<ReturnType<typeof findCliBinaries>>;
  timeoutMs?: number;
}

export class CliLoginBusyError extends Error {}

const authHosts = new Set([
  "auth.openai.com",
  "chatgpt.com",
  "claude.ai",
  "claude.com",
  "platform.claude.com",
  "console.anthropic.com",
  "accounts.google.com",
]);
const terminalMessage = "已在独立终端打开 Gemini CLI，请在终端内输入 /auth 登录（个人账号更推荐直接配置 GEMINI_API_KEY）。";
const launchError = "无法启动登录，请检查官方 CLI 是否已安装并可运行。";
const windows = process.platform === "win32";

function verificationUrl(output: string, atLimit: boolean, ended = false): string | undefined {
  const clean = stripVTControlCharacters(output);
  // S2 修复：运行中仅解析已换行的完整行，防止流式分块吐出半截 URL；进程结束后再允许解析尾行（除非达上限被截断）
  const lastNl = clean.lastIndexOf("\n");
  const text = ended && !atLimit ? clean : lastNl >= 0 ? clean.slice(0, lastNl + 1) : "";
  if (!text) return undefined;
  for (const match of text.matchAll(/(?:^|[\s(<"'])(https:\/\/[^\s<>"']+)/g)) {
    if (atLimit && match.index + match[0].length === text.length) continue;
    const candidate = match[1].replace(/[).,]+$/, "");
    // Check the raw authority too: URL normalizes empty credentials, ports and escapes.
    if (!/^https:\/\/[a-z0-9.-]+\//i.test(candidate) || /[\\#\x00-\x1f]/.test(candidate)) continue;
    try {
      const url = new URL(candidate);
      if (url.protocol !== "https:" || !authHosts.has(url.hostname) || url.username || url.password || url.port) continue;
      if (!/\/(?:oauth2?|auth|authorize|login|signin|activate|verify|device(?:auth)?)(?:\/|$)/i.test(url.pathname)) continue;
      // Claude uses code=true as a request flag. Never forward an authorization code.
      if ([...url.searchParams].some(([k, v]) => /^code$/i.test(k) ? v !== "true"
        : /^(?:code_verifier|password|.*token|.*secret|(?:api[_-]?)?key)$/i.test(k))) continue;
      if (safeSetting(candidate) && safeSetting(decodeURIComponent(candidate))) return candidate;
    } catch { /* Ignore malformed URLs and invalid percent encoding. */ }
  }
}

// Keep the two streams separate so interleaved chunks cannot manufacture a URL.
// No CLI output or exception text is ever used as a status message.
function captureOutput(child: ChildProcess) {
  let remaining = 16 * 1024;
  const output = { stdout: "", stderr: "" };
  const ended = { stdout: false, stderr: false };
  for (const name of ["stdout", "stderr"] as const) {
    const decoder = new StringDecoder("utf8");
    child[name]?.on("data", (data: Buffer | string) => {
      if (!remaining) return;
      const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data);
      output[name] += decoder.write(chunk.subarray(0, remaining));
      remaining = Math.max(0, remaining - chunk.length);
    });
    child[name]?.on("end", () => {
      ended[name] = true;
    });
  }
  return () => verificationUrl(output.stdout, !remaining, ended.stdout) ?? verificationUrl(output.stderr, !remaining, ended.stderr);
}

function launch(providerId: CliLoginProviderId, bin: string, spawnFn: NonNullable<LoginOptions["spawnFn"]>) {
  if (!isAbsolute(bin) || (windows && /["%!\x00-\x1f^&|<>]/.test(bin))) throw new Error(launchError);
  const env = buildMinimalEnv();
  for (const key of ["HOME", "USERPROFILE", "APPDATA", "LOCALAPPDATA", "PATHEXT", "XDG_CONFIG_HOME", "TERM"]) {
    if (process.env[key] !== undefined) env[key] = process.env[key];
  }
  if (windows) env.COMSPEC = systemProgram("cmd.exe");
  if (providerId === "codex-cli" && process.env.CODEX_HOME?.trim()) env.CODEX_HOME = resolve(process.env.CODEX_HOME.trim());
  if (providerId === "claude-code" && process.env.CLAUDE_CONFIG_DIR?.trim()) env.CLAUDE_CONFIG_DIR = resolve(process.env.CLAUDE_CONFIG_DIR.trim());
  const options: SpawnOptions = { shell: false, cwd: homedir(), env, detached: !windows };

  if (providerId === "gemini-cli") {
    if (process.env.GEMINI_CLI_HOME?.trim()) env.GEMINI_CLI_HOME = resolve(process.env.GEMINI_CLI_HOME.trim());
    options.stdio = "ignore";
    if (windows) {
      env.M3T_LOGIN_BIN = bin;
      // Keep the launcher alive so dashboard shutdown can terminate its process tree.
      return spawnFn(systemProgram("cmd.exe"), ["/d", "/v:off", "/c", 'start "Gemini CLI Login" /wait "%M3T_LOGIN_BIN%"'],
        { ...options, windowsVerbatimArguments: true, windowsHide: false });
    }
    if (process.platform === "darwin") return spawnFn("/usr/bin/open", ["-a", "Terminal", "--", bin], options);
    return spawnFn("x-terminal-emulator", ["-e", bin], options);
  }

  options.stdio = ["ignore", "pipe", "pipe"];
  options.windowsHide = true;
  const args = providerId === "codex-cli" ? ["login"] : ["auth", "login"];
  return windows && /\.(cmd|bat)$/i.test(bin)
    ? spawnFn(systemProgram("cmd.exe"), ["/d", "/c", bin, ...args], options)
    : spawnFn(bin, args, options);
}

export function createCliLoginManager(dataDir: string, opts: LoginOptions = {}) {
  let status: CliLoginStatus = { status: "idle", providerId: null, startedAt: null, finishedAt: null, message: "" };
  let active: { cancel: () => void; readUrl: () => string | undefined } | undefined;
  let disposed = false;
  const children = new Set<ChildProcess>();

  function getStatus(): CliLoginStatus {
    const url = active?.readUrl();
    return url ? { ...status, verificationUrl: url } : { ...status };
  }

  function terminate(child: ChildProcess) {
    if (!children.delete(child)) return;
    const kill = () => {
      try { child.kill("SIGKILL"); } catch { /* Already exited. */ }
    };
    if (child.pid && !opts.spawnFn) killTree(child.pid, kill);
    else kill();
  }

  async function start(id: unknown): Promise<CliLoginStatus> {
    const parsed = cliLoginProvider.safeParse(id);
    if (!parsed.success) throw new Error("仅支持官方 Codex、Claude 和 Gemini CLI 登录。");
    if (disposed) throw new Error("登录管理器已关闭。");
    const providerId = parsed.data;
    if (status.status === "running") {
      if (status.providerId === providerId) return getStatus();
      throw new CliLoginBusyError("其他 CLI 正在登录，请等待本次登录结束。");
    }

    const terminal = providerId === "gemini-cli";
    const attempt: CliLoginStatus = {
      status: "running", providerId, startedAt: new Date().toISOString(), finishedAt: null,
      message: terminal ? "正在打开 Gemini CLI…" : providerId === "claude-code"
        ? "请在浏览器中完成登录。如需手动粘贴授权码，请在终端运行 claude auth login。"
        : "请在浏览器中完成官方 CLI 登录。",
    };
    status = attempt;
    let child: ChildProcess;
    try {
      const bins = (opts.findBinaries ?? findCliBinaries)(dataDir);
      const bin = providerId === "codex-cli" ? bins.codexPath : terminal ? bins.geminiPath : bins.claudePath;
      if (!bin) throw new Error(launchError);
      child = launch(providerId, bin, opts.spawnFn ?? spawn);
    } catch {
      status = { ...attempt, status: "failed", finishedAt: new Date().toISOString(), message: launchError };
      return getStatus();
    }

    children.add(child);
    return new Promise(resolve => {
      const finish = (result: "failed" | "succeeded" | "opened_terminal", message: string) => {
        // A terminal launcher may spawn successfully but fail to open a window.
        const launcherFailed = attempt.status === "opened_terminal" && result === "failed";
        if (status !== attempt || (attempt.status !== "running" && !launcherFailed)) return;
        clearTimeout(timer);
        active = undefined;
        attempt.status = result;
        attempt.finishedAt = new Date().toISOString();
        attempt.message = message;
        resolve(getStatus());
      };
      const timer = setTimeout(() => {
        finish("failed", "登录超时，请重试。");
        terminate(child);
      }, opts.timeoutMs ?? 180_000);
      active = {
        cancel: () => finish("failed", "面板已关闭，登录已取消。"),
        readUrl: terminal ? () => undefined : captureOutput(child),
      };
      const onError = () => {
        finish("failed", launchError);
        terminate(child);
      };
      child.on("error", onError);
      child.stdout?.on("error", onError);
      child.stderr?.on("error", onError);
      child.once("spawn", () => {
        if (terminal) finish("opened_terminal", terminalMessage);
        else resolve(getStatus());
      });
      const onExit = (code: number | null) => {
        children.delete(child);
        if (code !== 0) finish("failed", "登录失败，请在本地终端检查 CLI 登录状态。");
        else if (terminal) finish("opened_terminal", terminalMessage);
        else finish("succeeded", "登录成功。");
      };
      child.once("exit", onExit);
      child.once("close", onExit);
    });
  }

  function dispose() {
    disposed = true;
    active?.cancel();
    for (const child of children) terminate(child);
  }

  return { start, getStatus, dispose };
}
