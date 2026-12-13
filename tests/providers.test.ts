import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import childProcess, { type SpawnOptions } from "node:child_process";
import { syncBuiltinESMExports } from "node:module";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_CONFIG } from "../src/shared/types.js";
import { runHealthCheck } from "../src/core/health.js";
import { runSubprocess } from "../src/core/runner.js";
import { askDeepSeek } from "../src/core/providers/deepseek.js";
import { runGptReview, runGptWorker } from "../src/core/providers/gpt.js";
import { getRunDetail, listRuns } from "../src/core/store.js";
import { fixture } from "./helpers.js";

function apiReply(content: string) {
  return Response.json({ choices: [{ message: { content } }] });
}

test("API routes use the selected model, avoid local writes to the project and redact outputs", async t => {
  const dataDir = fixture(t);
  const config = structuredClone(DEFAULT_CONFIG);
  config.roles.worker.candidates = ["openai-fallback"];
  process.env.DEEPSEEK_API_KEY = "fake-deepseek";
  process.env.OPENAI_API_KEY = "fake-openai";
  const requests: { url: string; body: Record<string, unknown>; headers: Headers }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(options.body)), headers: new Headers(options.headers) });
    return apiReply("ok sk-private");
  });
  const task = "suggest a plan";
  for (const model of ["deepseek-v4.1-flash", "deepseek-v4-flash", "custom"]) {
    const { record, output } = await askDeepSeek({ dataDir, config, task, model, mode: "deepseek-api" });
    assert.equal(output, "ok [REDACTED]");
    assert.equal(record.model, model === "custom" ? model : "deepseek-flash");
    assert.equal(getRunDetail(dataDir, record.id)?.fullOutput, output);
  }
  assert.equal(requests[0].url, "https://api.deepseek.com/chat/completions");
  assert.equal(requests[0].body.model, "deepseek-flash");
  assert.equal(requests[0].headers.get("Authorization"), "Bearer fake-deepseek");
  const result = await runGptWorker({ config, dataDir, workdir: dataDir, task });
  assert.equal(result.record.provider, "openai-api");
  assert.equal(result.record.status, "suggest");
  assert.equal(result.record.capabilityMode, "suggest");
  assert.match(result.output, /^【纯 API 只读建议】未修改工作区文件/);
  assert.equal(requests[3].body.reasoning_effort, "high");
  assert.equal(requests[3].headers.get("Authorization"), "Bearer fake-openai");
  assert.equal(listRuns(dataDir).length, 4);
});

test("health probes start in parallel, use low effort and never create history or clipboard entries", async t => {
  const dataDir = fixture(t);
  const config = structuredClone(DEFAULT_CONFIG);
  config.roles.worker.candidates = ["openai-fallback"];
  config.roles.advisor.candidates = ["deepseek-api"];
  process.env.DEEPSEEK_API_KEY = "fake-deepseek";
  process.env.OPENAI_API_KEY = "fake-openai";
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const efforts: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, options: RequestInit) => {
    efforts.push(JSON.parse(String(options.body)).reasoning_effort);
    await gate;
    return apiReply("OK");
  });
  const pending = runHealthCheck(config, dataDir);
  release();
  assert.deepEqual(efforts, [undefined, "low"]);
  const result = await pending;
  assert.equal(result.overallOk, true);
  assert.equal(result.items.length, 2);
  config.roles.advisor.candidates = ["clipboard-handoff"];
  const manual = await runHealthCheck(config, dataDir);
  assert.equal(manual.overallOk, false);
  assert.equal(manual.items[0].providerId, "clipboard");
  assert.equal(existsSync(join(dataDir, "history.jsonl")), false);
});

type Invocation = { command: string; args: string[]; opts: SpawnOptions; input: string };
type ResponseData = { stdout?: string; stderr?: string; code?: number };

// Keep all CLI and clipboard traffic local. Exercise the actual argument and stream handling.
function simulate(t: TestContext, reply: (call: Invocation) => ResponseData) {
  const calls: Invocation[] = [];
  const mock = t.mock.method(childProcess, "spawn", (command: string, args: string[], opts: SpawnOptions) => {
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), pid: 1234,
    });
    const call = { command, args, opts, input: "" };
    calls.push(call);
    child.stdin.on("data", chunk => { call.input += chunk.toString(); });
    child.stdin.on("end", () => {
      const result = reply(call);
      child.stdout.end(result.stdout ?? "");
      child.stderr.end(result.stderr ?? "");
      child.emit("close", result.code ?? 0);
    });
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  return calls;
}

test("Codex resume, conflict fallback, deep review and JSONL session handling", async t => {
  const dataDir = fixture(t);
  const config = structuredClone(DEFAULT_CONFIG);
  process.env.M3T_CODEX_PATH = process.execPath;
  const task = 'private task " & | %PATH%';
  const calls = simulate(t, ({ args }) => {
    if (args.includes("review")) return { code: 2, stderr: "--uncommitted cannot be used with [PROMPT]" };
    writeFileSync(args[args.indexOf("-o") + 1], args.includes("resume") ? "done" : "VERDICT: BLOCK");
    return { stdout: '{"type":"thread.started","thread_id":"session-2"}\n' };
  });
  const worker = await runGptWorker({ dataDir, config, workdir: dataDir, task, resumeSessionId: "session-1" });
  assert.equal(worker.record.sessionId, "session-2");
  assert.equal(worker.output, "done");
  assert.equal(calls[0].input, task);
  assert.equal(calls[0].opts.shell, false);
  assert.equal(calls[0].opts.windowsHide, true);
  assert.equal(calls[0].opts.env?.PYTHONIOENCODING, "utf-8");
  assert.ok(!calls[0].args.join(" ").includes(task));
  assert.equal(existsSync(calls[0].args[calls[0].args.indexOf("-o") + 1]), false);
  const review = await runGptReview({ dataDir, config, repoDir: dataDir, context: task, deep: true });
  assert.equal(review.record.verdict, "BLOCK");
  assert.equal(review.record.status, "blocked");
  assert.equal(calls.length, 2);
  assert.ok(!calls[1].args.includes("review"));
  assert.ok(calls[1].args.includes("model_reasoning_effort=ultra"));
  assert.equal(calls[1].args[2], "read-only");
  assert.ok(calls[1].input.includes(task));
  assert.equal(listRuns(dataDir).length, 2);
});

test("DeepSeek read-only tools, fallback to API and clipboard failure preserve the full question", async t => {
  const dataDir = fixture(t);
  const config = structuredClone(DEFAULT_CONFIG);
  process.env.M3T_CLAUDE_PATH = process.execPath;
  mkdirSync(join(dataDir, ".claude"));
  writeFileSync(join(dataDir, ".claude", "settings.json"), JSON.stringify({
    env: { ANTHROPIC_BASE_URL: "https://api.deepseek.com", ANTHROPIC_AUTH_TOKEN: "fakeCredential" },
  }));
  const calls = simulate(t, () => ({ code: 1, stderr: "unavailable" }));
  process.env.DEEPSEEK_API_KEY = "fakeCredential";
  t.mock.method(globalThis, "fetch", async () => apiReply("second choice"));
  const task = "check logic";
  const result = await askDeepSeek({ config, dataDir, workdir: dataDir, task });
  assert.equal(result.record.provider, "deepseek-api");
  assert.equal(result.output, "second choice");
  assert.deepEqual(calls[0].args.slice(0, 6), [
    "-p", "--safe-mode", "--tools", "Read,Glob,Grep", "--disallowedTools", "Bash,Edit,Write,NotebookEdit,WebFetch,WebSearch",
  ]);
  assert.equal(calls[0].input, task);
  delete process.env.DEEPSEEK_API_KEY;
  const manual = await askDeepSeek({ config, dataDir, task });
  assert.equal(calls[1].args[3], "");
  assert.equal(manual.record.status, "clipboard");
  assert.match(manual.output, /无法写入剪贴板/);
  assert.ok(manual.output.includes(task));
});

test("batch invocation separates shell syntax from stdin", async t => {
  const calls = simulate(t, () => ({ stdout: "ok" }));
  const stdin = "不要展开 %PATH% & |";
  await runSubprocess({ command: "mock tool.cmd", args: ["--tools", "", "model-value"], stdin });
  assert.equal(calls[0].input, stdin);
  assert.equal(calls[0].opts.shell, false);
  assert.ok(!calls[0].args.join(" ").includes(stdin));
  if (process.platform === "win32") {
    assert.match(calls[0].command, /cmd.exe$/i);
    assert.ok(!calls[0].args.join(" ").includes("model-value"));
    assert.equal(calls[0].opts.env?.M3T_BATCH_ARG_3, "model-value");
    await assert.rejects(runSubprocess({ command: "mock.bat", args: ['bad"&echo'] }));
  } else {
    assert.equal(calls[0].opts.detached, true);
  }
});

test("timeout targets the entire process tree and returns a timeout result", { timeout: 3000 }, async t => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), pid: 98765,
  });
  let termination: unknown[] = [];
  const spawn = t.mock.method(childProcess, "spawn", (command: string, args: string[]) => {
    if (command === "mock") return child;
    termination = [command, ...args];
    queueMicrotask(() => child.emit("close", null));
    return new EventEmitter();
  });
  t.mock.method(process, "kill", (pid: number, signal: string) => {
    termination = [pid, signal];
    queueMicrotask(() => child.emit("close", null));
    return true;
  });
  syncBuiltinESMExports();
  t.after(() => { spawn.mock.restore(); syncBuiltinESMExports(); });
  const result = await runSubprocess({ command: "mock", args: [], timeoutSec: 0.01 });
  assert.equal(result.timedOut, true);
  assert.equal(result.exitCode, 124);
  if (process.platform === "win32") {
    assert.match(String(termination[0]), /taskkill\.exe$/i);
    assert.deepEqual(termination.slice(1), ["/T", "/F", "/PID", String(child.pid)]);
  } else {
    assert.deepEqual(termination, [-child.pid, "SIGKILL"]);
  }
});

test("CLI health probes request ephemeral read-only execution without output files", async t => {
  const dataDir = fixture(t);
  const config = structuredClone(DEFAULT_CONFIG);
  process.env.M3T_CODEX_PATH = process.env.M3T_CLAUDE_PATH = process.execPath;
  mkdirSync(join(dataDir, ".claude"));
  writeFileSync(join(dataDir, ".claude", "settings.json"), JSON.stringify({
    env: { ANTHROPIC_BASE_URL: "https://api.deepseek.com", ANTHROPIC_API_KEY: "fakeCredential" },
  }));
  const calls = simulate(t, ({ args }) => ({
    stdout: args.includes("--json") ? '{"type":"item.completed","item":{"type":"agent_message","text":"OK"}}' : "OK",
  }));
  const result = await runHealthCheck(config, dataDir);
  assert.equal(result.overallOk, true);
  assert.equal(calls.length, 2);
  const [deepseek, gpt] = calls;
  assert.deepEqual(gpt.args.slice(0, 3), ["exec", "-s", "read-only"]);
  assert.ok(gpt.args.includes("--ephemeral") && !gpt.args.includes("-o"));
  assert.ok(gpt.args.includes("model_reasoning_effort=low"));
  assert.ok(deepseek.args.includes("--no-session-persistence"));
  assert.equal(deepseek.args[deepseek.args.indexOf("--tools") + 1], "");
  assert.equal(deepseek.args[deepseek.args.indexOf("--effort") + 1], "low");
  assert.equal(existsSync(join(dataDir, "history.jsonl")), false);
});
