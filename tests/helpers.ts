import { closeSync, mkdtempSync, openSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import childProcess, { spawnSync, type SpawnOptions } from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { PassThrough } from "node:stream";
import type { TestContext } from "node:test";

export function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), "m3t-test-"));
  const scoped = /^(?:M3T_|DASHSCOPE_|MOONSHOT_|ZHIPUAI_|ZHIPU_|ARK_|SILICONFLOW_|OPENROUTER_|GEMINI_|TEST_LOCAL_|OPENAI_|DEEPSEEK_|ANTHROPIC_|CODEX_|CLAUDE_|USERPROFILE$|HOME$|LOCALAPPDATA$|APPDATA$|PATH$)/i;
  const keys = () => Object.keys(process.env).filter(key => scoped.test(key));
  const env = Object.fromEntries(keys().map(key => [key, process.env[key]]));
  for (const key of keys()) delete process.env[key];
  Object.assign(process.env, { USERPROFILE: dir, HOME: dir, LOCALAPPDATA: dir, APPDATA: dir, PATH: "" });
  t.after(() => {
    for (const key of keys()) delete process.env[key];
    Object.assign(process.env, env);
    rmSync(dir, { recursive: true, force: true });
  });
  return dir;
}

// Real child processes with file-backed stdio when libuv pipes are unavailable.
export function runNode(args: string[], input = "", env = process.env) {
  const opts = { encoding: "utf8" as const, windowsHide: true, env, timeout: 15000 };
  const result = spawnSync(process.execPath, args, { ...opts, input });
  if (process.platform !== "win32" || (result.error as NodeJS.ErrnoException)?.code !== "EPERM") return result;
  const dir = mkdtempSync(join(tmpdir(), "m3t-stdio-"));
  const files = ["in", "out", "err"].map(f => join(dir, f));
  const fds: number[] = [];
  try {
    writeFileSync(files[0], input, { mode: 0o600 });
    for (const [i, file] of files.entries()) fds.push(openSync(file, i ? "wx" : "r", 0o600));
    const child = spawnSync(process.execPath, args, { ...opts, stdio: fds });
    return { ...child, stdout: readFileSync(files[1], "utf8"), stderr: readFileSync(files[2], "utf8") };
  } finally {
    for (const fd of fds) closeSync(fd);
    rmSync(dir, { recursive: true, force: true });
  }
}

// 受限 Windows 环境可能不提供 libuv 命名管道。
// 使用临时文件转发输出，保留真实命令、退出码、进程树和取消行为。
export function supportRestrictedPipes(t: TestContext, dir: string) {
  if (process.platform !== "win32") return;
  const error = spawnSync(process.execPath, ["--version"]).error as NodeJS.ErrnoException | undefined;
  if (error?.code !== "EPERM") return;
  const spawn = childProcess.spawn;
  let seq = 0;
  const mock = t.mock.method(childProcess, "spawn", (cmd: string, args: string[], opts: SpawnOptions) => {
    if (!Array.isArray(opts.stdio) || opts.stdio[0] !== "pipe") return spawn(cmd, args, opts);
    if (cmd === process.execPath && args[0]?.endsWith("server.mjs")) {
      // The installer writes all three JSON-RPC requests in the same tick.
      const child = Object.assign(new PassThrough(), {
        stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {},
      });
      queueMicrotask(() => {
        const result = runNode(args, child.stdin.read().toString(), opts.env);
        if (result.error || result.status !== 0) child.emit("error", result.error ?? new Error(result.stderr));
        child.stderr.end(result.stderr);
        child.stdout.end(result.stdout);
      });
      return child;
    }
    const files = ["out", "err"].map(kind => join(dir, kind + ++seq));
    const fds = files.map(file => openSync(file, "wx"));
    try {
      const child = spawn(cmd, args, { ...opts, stdio: ["ignore", ...fds] });
      const stdout = new PassThrough(), stderr = new PassThrough();
      const stdin = new PassThrough();
      stdin.on("data", () => { throw new Error("测试进程不应接收输入"); });
      child.once("close", () => {
        stdout.end(readFileSync(files[0]));
        stderr.end(readFileSync(files[1]));
      });
      return Object.assign(child, { stdin, stdout, stderr });
    } finally {
      for (const fd of fds) closeSync(fd);
    }
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
}
