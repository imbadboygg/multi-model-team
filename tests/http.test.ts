import assert from "node:assert/strict";
import { test } from "node:test";
import { buildPresetConfig, BUILTIN_PROVIDERS } from "../src/core/providers/catalog.js";
import { runAdvisor, runWorker } from "../src/core/providers/engine.js";
import { chat } from "../src/core/providers/http.js";
import { getRunDetail, listRuns } from "../src/core/store.js";
import { fixture } from "./helpers.js";

const base = { system: "plan", task: "question", timeoutSec: 0, effort: "persistent" as const };
const byId = (id: string) => BUILTIN_PROVIDERS.find(p => p.id === id)!;

test("OpenAI-compatible endpoints use the correct URL, key, content blocks and opt-in effort", async t => {
  fixture(t);
  const requests: { url: string; options: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, options: RequestInit) => {
    requests.push({ url, options });
    return Response.json({ choices: [{ message: { content: [
      { type: "text", text: "first" }, { type: "text", text: "Bearer rawKey" }, { type: "image", text: "hidden" },
    ] } }] });
  });
  for (const [id, url, credential] of [
    ["ollama", "http://127.0.0.1:11434/v1"], ["lmstudio", "http://127.0.0.1:1234/v1"],
    ["deepseek", "https://api.deepseek.com", "DEEPSEEK_API_KEY"],
    ["qwen", "https://dashscope.aliyuncs.com/compatible-mode/v1", "DASHSCOPE_API_KEY"],
    ["kimi", "https://api.moonshot.cn/v1", "MOONSHOT_API_KEY"],
    ["openai", "https://api.openai.com/v1", "OPENAI_API_KEY"],
  ]) {
    if (credential) process.env[credential] = "fake-key-" + id;
    const provider = byId(id);
    const result = await chat({ ...base, provider, model: provider.defaultModel });
    assert.equal(result.status, "ok");
    assert.equal(result.output, "first\n[REDACTED]");
    const request = requests.at(-1)!;
    assert.equal(request.url, url + "/chat/completions");
    assert.equal(request.options.redirect, "error");
    assert.equal(request.options.method, "POST");
    const headers = new Headers(request.options.headers);
    assert.equal(headers.get("Authorization"), credential ? "Bearer fake-key-" + id : null);
    const body = JSON.parse(String(request.options.body));
    assert.equal(body.model, provider.defaultModel);
    assert.equal(body.reasoning_effort, id === "openai" ? "high" : undefined);
    assert.deepEqual(body.messages, [{ role: "system", content: "plan" }, { role: "user", content: "question" }]);
  }
});

test("Anthropic Messages uses system separately and only returns text blocks", async t => {
  fixture(t);
  process.env.ANTHROPIC_API_KEY = "anthropic-fake-key";
  const requests: { url: string; init: RequestInit }[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    requests.push({ url, init });
    return Response.json({ content: [
      { type: "thinking", thinking: "ignore" }, { type: "text", text: "hello" },
      { type: "tool_use", text: "never" }, { type: "text", text: "anthropic-fake-key" },
    ] });
  });
  const result = await chat({ ...base, provider: byId("anthropic"), model: "claude-sonnet-4-5" });
  assert.equal(result.output, "hello\n[REDACTED]");
  const [{ url, init }] = requests;
  assert.equal(url, "https://api.anthropic.com/v1/messages");
  assert.equal(init.redirect, "error");
  const headers = new Headers(init.headers);
  assert.equal(headers.get("x-api-key"), "anthropic-fake-key");
  assert.equal(headers.get("anthropic-version"), "2023-06-01");
  assert.equal(headers.has("Authorization"), false);
  const body = JSON.parse(String(init.body));
  assert.equal(body.system, "plan");
  assert.deepEqual(body.messages, [{ role: "user", content: "question" }]);
  assert.ok(body.max_tokens > 0);
  assert.equal(body.reasoning_effort, undefined);
});

test("fallback chain follows configured order, records a single run and never reroutes explicit member calls", async t => {
  const dataDir = fixture(t);
  const config = buildPresetConfig("cn-cloud");
  process.env.DASHSCOPE_API_KEY = "mock-qwen";
  process.env.DEEPSEEK_API_KEY = "mock-deepseek";
  const calls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    calls.push(url);
    if (url.includes("dashscope")) return new Response("server private details", { status: 503 });
    return Response.json({ choices: [{ message: { content: "OK" } }] });
  });
  const opts = { dataDir, config, task: "code", providers: BUILTIN_PROVIDERS };
  const { record, output } = await runAdvisor(opts);
  assert.equal(output, "OK");
  assert.equal(record.roleId, "advisor");
  assert.equal(record.memberId, "deepseek");
  assert.deepEqual(record.fallbackAttempts, ["qwen"]);
  assert.equal(record.adapter, "openai-chat");
  assert.equal(record.capabilityMode, "read-only");
  assert.deepEqual(listRuns(dataDir), [record]);
  assert.equal(calls.length, 2);
  const forced = await runAdvisor({ ...opts, memberId: "qwen" });
  assert.equal(forced.record.status, "error");
  assert.doesNotMatch(forced.output, /server private details/);
  assert.equal(calls.length, 3);
  const suggestion = await runWorker({ ...opts, workdir: dataDir });
  assert.equal(suggestion.record.status, "suggest");
  assert.match(suggestion.output, /^【纯 API 只读建议】未修改工作区文件/);
  assert.deepEqual(getRunDetail(dataDir, suggestion.record.id), { ...suggestion.record, fullOutput: suggestion.output });
});

test("HTTP timeout and cancellation propagate into fetch and cancellation stops the fallback chain", async t => {
  const dataDir = fixture(t);
  const abort = new AbortController();
  const signals: AbortSignal[] = [];
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    const signal = init.signal!;
    signals.push(signal);
    return new Promise((_resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("no abort")), 1500);
      signal.addEventListener("abort", () => { clearTimeout(timer); reject(signal.reason); }, { once: true });
    });
  });
  const pending = runAdvisor({ dataDir, config: buildPresetConfig("local-free"), task: "plan", signal: abort.signal });
  abort.abort();
  assert.match((await pending).output, /取消/);
  assert.equal(signals.length, 1);
  assert.equal(signals[0].aborted, true);
  const result = await chat({ ...base, timeoutSec: 0.01, model: "local", provider: byId("ollama") });
  assert.equal(signals[1].aborted, true);
  assert.equal(result.status, "timeout");
});
