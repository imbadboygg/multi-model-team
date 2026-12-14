import { spawn } from "node:child_process";
import { basename, join } from "node:path";
import { performance } from "node:perf_hooks";

interface SubprocessOptions {
  command: string;
  args: string[];
  cwd?: string;
  stdin?: string;
  timeoutSec?: number;
  env?: Record<string, string>;
  minimalEnv?: boolean;
  signal?: AbortSignal;
}

export interface ProcessResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  timedOut: boolean;
  aborted?: boolean;
  durationMs: number;
}

const windows = process.platform === "win32";
export function systemProgram(name: string) {
  return join(process.env.SystemRoot || "C:\\Windows", "System32", name);
}

export function buildMinimalEnv(): NodeJS.ProcessEnv {
  const keys = windows
    ? ["SystemRoot", "COMSPEC", "WINDIR", "PATH", "TEMP", "TMP"]
    : ["PATH", "HOME", "LANG", "LC_ALL", "DISPLAY", "WAYLAND_DISPLAY", "XDG_RUNTIME_DIR", "TMPDIR"];
  const out: NodeJS.ProcessEnv = {};
  for (const k of keys) {
    if (process.env[k] !== undefined) out[k] = process.env[k];
  }
  return out;
}

function invocation(command: string, args: string[], env: NodeJS.ProcessEnv) {
  if (!windows || !/\.(cmd|bat)$/i.test(command)) return { command, args, windowsVerbatimArguments: false };
  const refs = [command, ...args].map((arg, i) => {
    if (!arg) return '""';
    if (/["%!\x00-\x1f^&|<>]/.test(arg)) throw new Error("批处理参数包含不安全字符，请指定原生可执行文件");
    const name = "M3T_BATCH_ARG_" + i;
    env[name] = arg;
    return '"%' + name + '%"';
  });
  return {
    command: systemProgram("cmd.exe"),
    args: ["/d", "/v:off", "/s", "/c", '"' + refs.join(" ") + '"'],
    windowsVerbatimArguments: true,
  };
}

export function killTree(pid: number, fallback: () => void) {
  if (!windows) {
    try { process.kill(-pid, "SIGKILL"); } catch { fallback(); }
    return;
  }
  try {
    const killer = spawn(systemProgram("taskkill.exe"), ["/T", "/F", "/PID", String(pid)],
      { windowsHide: true, shell: false, stdio: "ignore", env: buildMinimalEnv() });
    killer.once("error", fallback);
    killer.once("exit", code => { if (code !== 0) fallback(); });
  } catch { fallback(); }
}

export async function runSubprocess(opts: SubprocessOptions): Promise<ProcessResult> {
  const started = performance.now();
  if (opts.signal?.aborted) {
    return { stdout: "", stderr: "任务已取消", exitCode: 130, timedOut: false, aborted: true, durationMs: 0 };
  }
  const baseEnv = opts.minimalEnv ? buildMinimalEnv() : { ...process.env };
  const env = { ...baseEnv, ...opts.env, ...(opts.minimalEnv ? {} : { PYTHONIOENCODING: "utf-8" }) };
  const { command, args, windowsVerbatimArguments } = invocation(opts.command, opts.args, env);
  return new Promise(resolve => {
    let stdout = "", stderr = "", timedOut = false, aborted = false;
    const start = () => spawn(command, args, {
      cwd: opts.cwd, env, shell: false, windowsHide: true, windowsVerbatimArguments,
      detached: !windows, stdio: ["pipe", "pipe", "pipe"],
    });
    let child: ReturnType<typeof start>;
    try { child = start(); }
    catch (error) {
      resolve({ stdout, stderr: String(error), exitCode: 1, timedOut, durationMs: Math.round(performance.now() - started) });
      return;
    }
    const terminate = () => {
      if (!child.pid) return;
      killTree(child.pid, () => child.kill("SIGKILL"));
    };
    const timer = opts.timeoutSec && opts.timeoutSec > 0 ? setTimeout(() => {
      timedOut = true;
      terminate();
    }, opts.timeoutSec * 1000) : undefined;
    const onAbort = () => {
      aborted = true;
      terminate();
    };
    opts.signal?.addEventListener("abort", onAbort, { once: true });

    child.stdout.setEncoding("utf8").on("data", chunk => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", chunk => { stderr += chunk; });
    child.on("error", err => { stderr += err.message; });
    child.stdin.on("error", err => {
      if ((err as NodeJS.ErrnoException).code !== "EPIPE") stderr += err.message;
    });
    child.once("close", code => {
      clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      resolve({
        stdout, stderr,
        exitCode: timedOut ? 124 : aborted ? 130 : code ?? 1,
        timedOut, aborted, durationMs: Math.round(performance.now() - started),
      });
    });
    const isWinClip = windows && basename(command).toLowerCase() === "clip.exe";
    child.stdin.end(opts.stdin ?? "", isWinClip ? "utf16le" : "utf8");
  });
}
