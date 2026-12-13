import assert from "node:assert/strict";
import childProcess, { type SpawnOptions, type SpawnSyncOptionsWithStringEncoding } from "node:child_process";
import { EventEmitter } from "node:events";
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { startDashboardServer } from "../src/codex/dashboard-server.js";
import { applyTeamPreset, saveConfig } from "../src/core/config.js";
import { discoverLocalSubscriptions, findGeminiExecutable, probeEnvironment } from "../src/core/envprobe.js";
import { probeSingleMember } from "../src/core/health.js";
import { buildPresetConfig, BUILTIN_PROVIDERS, loadProviderCatalog, removeLocalProvider,
  saveLocalProvider, validEndpoint } from "../src/core/providers/catalog.js";
import { buildChildEnv, gemini } from "../src/core/providers/cli.js";
import { runAdvisor, runWorker } from "../src/core/providers/engine.js";
import { chat } from "../src/core/providers/http.js";
import { deleteSecret, getSecretSource, getVaultBackendInfo, hasSecret, listSecretNames, resolveSecret, setSecret } from "../src/core/secrets.js";
import { clearRuntimeSecrets, redactSecrets, registerRuntimeSecret, safeSetting, SENSITIVE_ENV_VARS } from "../src/core/security.js";
import { createServer } from "../src/core/server.js";
import { appendRun, listRuns } from "../src/core/store.js";
import { buildDshTools, getDshDashboardState } from "../src/dsh/index.js";
import { DEFAULT_CONFIG } from "../src/shared/types.js";
import { fixture, runNode } from "./helpers.js";

function setup(t: TestContext) {
  const dir = fixture(t);
  process.env.M3T_VAULT_BACKEND = "file";
  process.env.M3T_OPEN_BROWSER = "0";
  clearRuntimeSecrets();
  t.after(clearRuntimeSecrets);
  return dir;
}

const key = "ZHIPU_CODING_API_KEY";
const secret = 'opaque-p%/+q"\\tail987';
const relay = {
  id: "test-relay", label: "Lab relay", category: "subscription", adapter: "openai-chat",
  baseUrl: "https://lab.example/v1", credentialEnv: "TEST_LOCAL_API_TOKEN", defaultModel: "lab-model",
};
const byId = (id: string) => BUILTIN_PROVIDERS.find(p => p.id === id)!;
const variants = [secret, encodeURIComponent(secret), JSON.stringify(secret).slice(1, -1)];

test("vault encrypts the map, respects environment precedence and supports idempotent deletion", t => {
  const dir = setup(t);
  assert.equal(getVaultBackendInfo(dir), "file-aes-gcm-0600");
  assert.equal(getSecretSource(dir, key), "none");
  assert.equal(resolveSecret(dir, key), undefined);
  assert.equal(hasSecret(dir, key), false);
  assert.deepEqual(listSecretNames(dir), []);
  setSecret(dir, key, secret);
  setSecret(dir, "TEST_LOCAL_AUTH_TOKEN", "secondCredential");
  const raw = readFileSync(join(dir, "secrets.vault.json"), "utf8");
  assert.ok(!raw.includes(key) && !raw.includes("opaque-") && !raw.includes("secondCredential"));
  const envelope = JSON.parse(raw);
  assert.equal(envelope.version, 1);
  assert.equal(envelope.backend, "file-aes-gcm-0600");
  assert.equal(envelope.wrappedKey, undefined);
  assert.equal(Buffer.from(envelope.iv, "base64").length, 12);
  assert.equal(Buffer.from(envelope.tag, "base64").length, 16);
  assert.equal(statSync(join(dir, "runtime", "vault.key")).size, 32);
  assert.deepEqual(listSecretNames(dir), ["TEST_LOCAL_AUTH_TOKEN", key]);
  assert.equal(resolveSecret(dir, key), secret);
  assert.equal(getSecretSource(dir, key), "vault");
  assert.equal(hasSecret(dir, key), true);
  assert.equal(resolveSecret(dir, key, { [key]: "overridden" }), "overridden");
  assert.equal(getSecretSource(dir, key, { [key]: "overridden" }), "env");
  assert.equal(resolveSecret(dir, key, { [key]: "   " }), secret);
  assert.equal(deleteSecret(dir, key), true);
  assert.equal(deleteSecret(dir, key), false);
  assert.equal(hasSecret(dir, key), false);
  assert.deepEqual(listSecretNames(dir), ["TEST_LOCAL_AUTH_TOKEN"]);
});

test("vault validates names on read and write and enforces the UTF-8 byte limit", t => {
  const dir = setup(t);
  for (const name of ["PATH", "api_key", "AWS_X_API_KEY", "AWS_AUTH_TOKEN", "A-B_API_TOKEN",
    "API_TOKEN", "TEST_KEY", "1_API_KEY", "A_API_KEY\n", "../bad_API_KEY"]) {
    assert.throws(() => setSecret(dir, name, secret));
    assert.throws(() => deleteSecret(dir, name));
    assert.throws(() => resolveSecret(dir, name, { [name]: secret }));
  }
  for (const value of ["", "  ", "a\nb", "a\0", "a\x7f", "é".repeat(2049)]) {
    assert.throws(() => setSecret(dir, key, value));
  }
  assert.ok(!existsSync(join(dir, "secrets.vault.json")));
  setSecret(dir, key, "é".repeat(2048));
  assert.equal(resolveSecret(dir, key)?.length, 2048);
});

test("authenticated decryption fails closed on ciphertext damage and refuses overwrites", t => {
  const dir = setup(t);
  setSecret(dir, key, secret);
  assert.equal(resolveSecret(dir, key), secret);
  const path = join(dir, "secrets.vault.json");
  const envelope = JSON.parse(readFileSync(path, "utf8"));
  const ciphertext = Buffer.from(envelope.ciphertext, "base64");
  ciphertext[0] ^= 1;
  const tampered = JSON.stringify({ ...envelope, ciphertext: ciphertext.toString("base64") }) + "\n";
  writeFileSync(path, tampered);
  assert.throws(() => resolveSecret(dir, key), /authenticate/);
  assert.throws(() => setSecret(dir, key, "replacement"));
  assert.equal(readFileSync(path, "utf8"), tampered);
});

test("rejects symlinks and junctions for vault, key, runtime and local provider files", t => {
  const root = setup(t);
  const target = join(root, "target");
  mkdirSync(target);
  for (const [index, name] of ["secrets.vault.json", "runtime", "runtime/vault.key", "providers.local.json"].entries()) {
    const dir = join(root, String(index));
    mkdirSync(dir);
    if (name.includes("/")) mkdirSync(join(dir, "runtime"), { mode: 0o700 });
    symlinkSync(target, join(dir, name), process.platform === "win32" ? "junction" : "dir");
    if (name === "providers.local.json") {
      assert.throws(() => saveLocalProvider(dir, relay), /symlink/);
      assert.throws(() => removeLocalProvider(dir, relay.id), /symlink/);
    } else {
      assert.throws(() => setSecret(dir, key, secret), /symlink/);
    }
  }
  assert.ok(!existsSync(join(target, "vault.key")));
});

test("cached reads recheck key permissions on POSIX and key size on all platforms", t => {
  const dir = setup(t);
  setSecret(dir, key, secret);
  assert.equal(resolveSecret(dir, key), secret);
  const runtime = join(dir, "runtime");
  const keyFile = join(runtime, "vault.key");
  if (process.platform !== "win32") {
    for (const [file, mode] of [[runtime, 0o700], [keyFile, 0o600], [join(dir, "secrets.vault.json"), 0o600]] as const) {
      assert.equal(statSync(file).mode & 0o777, mode);
      chmodSync(file, mode | 0o040);
      assert.throws(() => resolveSecret(dir, key), /permissions/);
      chmodSync(file, mode);
    }
  }
  writeFileSync(keyFile, Buffer.alloc(31));
  assert.throws(() => resolveSecret(dir, key));
});

test("Windows DPAPI uses CurrentUser and only stdin for the wrapping material", t => {
  const dir = setup(t);
  if (process.platform !== "win32") {
    delete process.env.M3T_VAULT_BACKEND;
    assert.equal(getVaultBackendInfo(dir), "file-aes-gcm-0600");
    return;
  }
  delete process.env.M3T_VAULT_BACKEND;
  const calls: string[] = [];
  let master = "";
  const wrapped = Buffer.from("simulated-dpapi-envelope").toString("base64");
  const mock = t.mock.method(childProcess, "spawnSync", (cmd: string, args: string[], opts: SpawnSyncOptionsWithStringEncoding) => {
    assert.match(cmd, /powershell\.exe$/i);
    assert.deepEqual(args.slice(0, 3), ["-NoProfile", "-NonInteractive", "-Command"]);
    const script = args[3];
    assert.match(script, /CurrentUser/);
    assert.match(script, /In.ReadToEnd/);
    const input = String(opts.input);
    assert.ok(!args.join(" ").includes(input));
    calls.push(script);
    if (script.includes("::Protect(")) {
      master = input;
      assert.equal(Buffer.from(master, "base64").length, 32);
      return { status: 0, stdout: wrapped };
    }
    assert.match(script, /::Unprotect\(/);
    assert.equal(input, wrapped);
    return { status: 0, stdout: master };
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  setSecret(dir, key, secret);
  assert.equal(resolveSecret(dir, key), secret);
  assert.equal(hasSecret(dir, key), true);
  assert.equal(calls.length, 2);
  const raw = readFileSync(join(dir, "secrets.vault.json"), "utf8");
  assert.ok(!raw.includes(master));
  assert.equal(JSON.parse(raw).wrappedKey, wrapped);
  assert.equal(JSON.parse(raw).backend, "windows-dpapi");
  assert.equal(existsSync(join(dir, "runtime", "vault.key")), false);
});

test("vault and runtime redaction handle full raw, encoded and JSON-escaped values including prefixed keys", t => {
  const dir = setup(t);
  setSecret(dir, key, secret);
  for (const value of variants) {
    assert.equal(redactSecrets("x" + value + "x"), "x[REDACTED]x");
    assert.equal(safeSetting(value), false);
  }
  clearRuntimeSecrets();
  assert.equal(redactSecrets(secret), secret);
  assert.equal(hasSecret(dir, key), true);
  assert.equal(redactSecrets(secret), "[REDACTED]");
  registerRuntimeSecret("sk-abc/partial+secret");
  assert.equal(redactSecrets("sk-abc/partial+secret"), "[REDACTED]");
  registerRuntimeSecret("tiny");
  assert.equal(safeSetting("tiny"), true);
});

test("Coding Plan endpoints and presets stay separate from pay-as-you-go and legacy DeepSeek", t => {
  const dir = setup(t);
  for (const [id, baseUrl, credentialEnv, defaultModel] of [
    ["zhipu-coding", "https://open.bigmodel.cn/api/coding/paas/v4", key, "glm-4.7"],
    ["bailian-coding", "https://coding.dashscope.aliyuncs.com/v1", "DASHSCOPE_CODING_API_KEY", "qwen3-coder-plus"],
    ["volcengine-coding", "https://ark.cn-beijing.volces.com/api/coding/v3", "ARK_CODING_API_KEY", "doubao-seed-code-preview"],
    ["kimi-coding", "https://api.kimi.com/coding/v1", "MOONSHOT_CODING_API_KEY", "kimi-for-coding"],
  ]) {
    const p = byId(id);
    assert.deepEqual([p.baseUrl, p.credentialEnv, p.defaultModel], [baseUrl, credentialEnv, defaultModel]);
    assert.ok(validEndpoint(baseUrl) && SENSITIVE_ENV_VARS.includes(credentialEnv));
    assert.equal(p.category, "subscription");
    assert.equal(p.billingKind, "subscription");
    assert.match(p.docsUrl!, /^https:/);
    assert.equal(p.adapter, "openai-chat");
  }
  const coding = applyTeamPreset(dir, "cn-coding");
  assert.deepEqual(coding.members.map(m => m.providerId), ["bailian-coding", "zhipu-coding", "ollama"]);
  const cli = applyTeamPreset(dir, "subscription-cli");
  assert.deepEqual(cli.members.map(m => m.providerId), ["codex-cli", "gemini-cli", "claude-code"]);
  assert.equal(cli.roles.worker.candidates[0], "codex-cli");
  assert.equal(cli.members[2].model, "claude-sonnet-4-5");
  assert.equal(DEFAULT_CONFIG.members.find(m => m.id === "deepseek-cli")?.model, "deepseek-v4.1-flash");
  assert.deepEqual(byId("gemini-cli").capabilities, ["chat", "read-dir"]);
});

test("relay edits validate endpoints, reject privileged fields and built-in IDs, back up and remove safely", t => {
  const dir = setup(t);
  const file = join(dir, "providers.local.json");
  for (const invalid of [{ id: "GemINI-CLI" }, { id: "openai" }, { baseUrl: "http://remote.example" },
    { baseUrl: "http://127.1" }, { baseUrl: "https://x@bad/" }, { credentialEnv: "PATH" },
    { secretValue: secret }, { adapter: "gemini-cli" }]) {
    assert.throws(() => saveLocalProvider(dir, { ...relay, ...invalid }));
  }
  assert.throws(() => removeLocalProvider(dir, "ZHIPU-CODING"));
  assert.equal(existsSync(file), false);
  saveLocalProvider(dir, relay);
  const initial = readFileSync(file, "utf8");
  saveLocalProvider(dir, { ...relay, label: "Updated" });
  assert.equal(readFileSync(file + ".bak", "utf8"), initial);
  assert.equal(loadProviderCatalog(dir).at(-1)?.label, "Updated");
  removeLocalProvider(dir, relay.id);
  assert.deepEqual(loadProviderCatalog(dir), BUILTIN_PROVIDERS);
  writeFileSync(file, "{corrupt");
  assert.throws(() => saveLocalProvider(dir, relay));
  assert.equal(readFileSync(file, "utf8"), "{corrupt");
});

test("local discovery only contacts literal loopback services and reports presence without reading logins", async t => {
  const dir = setup(t);
  process.env.GEMINI_BIN = process.execPath;
  assert.equal(findGeminiExecutable(), process.execPath);
  for (const [folder, file] of [[".gemini", "oauth_creds.json"], [".claude", ".credentials.json"], [".codex", "auth.json"]]) {
    mkdirSync(join(dir, folder));
    writeFileSync(join(dir, folder, file), "invalid JSON must not be parsed");
  }
  setSecret(dir, key, secret);
  process.env.ARK_CODING_API_KEY = "private-env-value";
  const config = buildPresetConfig("cn-coding");
  const providers = loadProviderCatalog(dir);
  providers.find(p => p.id === "ollama")!.baseUrl = "https://ignored.example";
  const env = probeEnvironment(config, dir, providers);
  assert.ok(env.claudeLoggedIn && env.codexLoggedIn && env.geminiLoggedIn);
  assert.equal(env.secretSources[key], "vault");
  assert.equal(env.secretSources.ARK_CODING_API_KEY, "env");
  assert.equal(env.detectedCredentials[key], true);
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    urls.push(url);
    assert.equal(opts.redirect, "error");
    assert.equal(opts.credentials, "omit");
    assert.equal(opts.headers, undefined);
    assert.ok(opts.signal);
    return url.includes("11434") ? Response.json({ data: [{ id: "model-a" }, { id: "model-a" }, { id: "bad model" }] })
      : new Response(" ".repeat(65537) + '{"data":[]}');
  });
  const scan = await discoverLocalSubscriptions(dir, config, providers);
  assert.deepEqual(urls, ["http://127.0.0.1:11434/v1/models", "http://127.0.0.1:1234/v1/models"]);
  assert.equal(scan.cliSubscriptions.length, 3);
  assert.ok(scan.cliSubscriptions.every(item => item.loggedIn && !item.alreadyInMembers));
  assert.ok(scan.cliSubscriptions.find(c => c.providerId === "gemini-cli")?.installed);
  assert.equal(scan.configuredCodingPlans.length, 4);
  assert.equal(scan.configuredCodingPlans.find(p => p.credentialEnv === key)?.source, "vault");
  assert.equal(scan.configuredCodingPlans.find(p => p.providerId === "bailian-coding")?.source, "none");
  assert.deepEqual(scan.localServices[0].models, ["model-a"]);
  assert.equal(scan.localServices[0].alreadyInMembers, true);
  assert.equal(scan.localServices[1].reachable, false);
  assert.doesNotMatch(JSON.stringify(scan), /invalid JSON|private-env-value|opaque-/);
});

test("discovery aborts stalled local reads and rejects oversized Content-Length", async t => {
  const dir = setup(t);
  let aborted = false;
  const timer = setTimeout(() => {}, 2000);
  t.after(() => clearTimeout(timer));
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    if (url.includes("11434")) return new Response('{"data":[]}', { headers: { "content-length": "65537" } });
    opts.signal!.addEventListener("abort", () => { aborted = true; });
    return new Response(new ReadableStream());
  });
  const scan = await discoverLocalSubscriptions(dir, DEFAULT_CONFIG);
  assert.equal(aborted, true);
  assert.ok(scan.localServices.every(s => !s.reachable && s.models.length === 0));
});

test("HTTP rechecks endpoints and caps declared and streamed body sizes at 8 MiB", async t => {
  const dataDir = setup(t);
  const provider = byId("ollama");
  const base = { dataDir, provider, model: "demo", task: "task", system: "", timeoutSec: 1 };
  let calls = 0;
  const ok = JSON.stringify({ choices: [{ message: { content: "large" } }] });
  t.mock.method(globalThis, "fetch", async () => {
    calls++;
    if (calls === 1) return new Response(ok, { headers: { "Content-Length": String(8 * 1024 * 1024 + 1) } });
    return new Response(new ReadableStream({ start(controller) {
      controller.enqueue(Buffer.alloc(8 * 1024 * 1024, 32));
      controller.enqueue(Buffer.from(ok));
      controller.close();
    } }));
  });
  const invalid = await chat({ ...base, provider: { ...provider, baseUrl: "http://untrusted.example" } });
  assert.equal(invalid.status, "error");
  assert.equal(calls, 0);
  assert.equal((await chat(base)).status, "error");
  assert.equal((await chat(base)).status, "error");
  assert.equal(calls, 2);
});

test("runs, member health and DSH use the active vault key, then prefer environment overrides", async t => {
  const dataDir = setup(t);
  const config = applyTeamPreset(dataDir, "cn-coding");
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    assert.equal(url, byId("zhipu-coding").baseUrl + "/chat/completions");
    assert.equal(opts.redirect, "error");
    requests.push(new Headers(opts.headers).get("authorization")!);
    return Response.json({ choices: [{ message: { content: "OK" } }] });
  });
  setSecret(dataDir, key, "vault-first");
  const opts = { dataDir, config, memberId: "zhipu-coding", task: "test" };
  assert.equal((await runAdvisor(opts)).output, "OK");
  setSecret(dataDir, key, "vault-second");
  assert.ok((await probeSingleMember(config, dataDir, BUILTIN_PROVIDERS, opts.memberId)).ok);
  assert.equal(getDshDashboardState(dataDir).env.secretSources[key], "vault");
  const dsh = buildDshTools(dataDir).find(tool => tool.name === "ask_advisor")!;
  assert.equal((await dsh.execute({ memberId: opts.memberId, task: "test" })).output, "OK");
  process.env[key] = "env-override";
  assert.equal((await runAdvisor(opts)).output, "OK");
  assert.deepEqual(requests, ["Bearer vault-first", "Bearer vault-second", "Bearer vault-second", "Bearer env-override"]);
});

test("child env is allowlisted and extra values cannot reintroduce unrelated secrets", t => {
  setup(t);
  process.env.OPENAI_API_KEY = "unrelated";
  process.env.GEMINI_API_KEY = "allowed";
  process.env.TEST_LOCAL_API_TOKEN = "custom";
  const env = buildChildEnv(["GEMINI_API_KEY"], { M3T_CHILD: "1", DEEPSEEK_API_KEY: "blocked", aws_session_token: "bad" });
  assert.equal(env.GEMINI_API_KEY, "allowed");
  for (const name of SENSITIVE_ENV_VARS.filter(k => k !== "GEMINI_API_KEY")) assert.equal(env[name], undefined);
  assert.equal(env.TEST_LOCAL_API_TOKEN, undefined);
  assert.equal(env.aws_session_token, undefined);
  assert.equal(env.M3T_CHILD, "1");
  assert.equal(env.PATH, process.env.PATH);
});

test("Gemini receives stdin only, limited tools and its own credential, supports health and suggestion mode", async t => {
  const dataDir = setup(t);
  process.env.M3T_GEMINI_PATH = process.execPath;
  process.env.OPENAI_API_KEY = "unrelated";
  setSecret(dataDir, "GEMINI_API_KEY", secret);
  const config = buildPresetConfig("subscription-cli");
  const memberId = "gemini-cli";
  const env = probeEnvironment(config, dataDir);
  assert.equal(env.geminiLoggedIn, true);
  assert.equal(env.roles.advisor.capabilityMode, "read-only");
  const calls: { args: string[]; opts: SpawnOptions; input: string; settings: string }[] = [];
  const mock = t.mock.method(childProcess, "spawn", (_cmd: string, args: string[], opts: SpawnOptions) => {
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(),
    });
    const settings = readFileSync(opts.env!.GEMINI_CLI_SYSTEM_SETTINGS_PATH!, "utf8");
    const call = { args, opts, input: "", settings };
    calls.push(call);
    child.stdin.on("data", chunk => { call.input += chunk.toString(); });
    child.stdin.on("end", () => {
      child.stdout.end(calls.length === 1 ? JSON.stringify({ response: "answer " + secret }) : "  OK\n");
      child.emit("close", 0);
    });
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  const task = "private-line\n& hidden";
  const run = await runWorker({ config, dataDir, memberId, task, workdir: dataDir });
  assert.equal(run.record.status, "suggest");
  assert.equal(run.record.capabilityMode, "suggest");
  assert.equal(run.record.adapter, memberId);
  assert.match(run.output, /answer \[REDACTED\]/);
  assert.equal(listRuns(dataDir)[0].adapter, memberId);
  const first = calls[0];
  assert.deepEqual(first.args, ["-m", "gemini-2.5-pro", "--output-format", "json"]);
  assert.ok(first.input.includes(task));
  assert.equal(first.opts.env!.GEMINI_API_KEY, secret);
  assert.equal(first.opts.env!.OPENAI_API_KEY, undefined);
  assert.deepEqual(JSON.parse(first.settings).tools.core, ["read_file", "list_directory", "glob", "search_file_content"]);
  assert.ok(!existsSync(first.opts.env!.GEMINI_CLI_SYSTEM_SETTINGS_PATH!));
  assert.equal((await probeSingleMember(config, dataDir, BUILTIN_PROVIDERS, memberId)).ok, true);
  const direct = { command: process.execPath, prompt: task, model: "valid", timeoutSec: 1 };
  await assert.rejects(gemini({ ...direct, model: "-invalid" }));
  assert.equal((await gemini({ ...direct, signal: AbortSignal.abort() })).status, "timeout");
  assert.equal(calls.length, 2);
});

async function broker(t: TestContext) {
  const dir = setup(t);
  const dashboard = await startDashboardServer({ dataDir: dir, idleTimeoutMs: 0, writeRuntimeFile: true });
  t.after(() => dashboard.close());
  const headers: Record<string, string> = {
    Origin: new URL(dashboard.baseUrl).origin, "X-M3T-Request": "1", "Content-Type": "application/json",
  };
  const send = (path: string, data: unknown, method = "POST", override: Record<string, string | null> = {}) =>
    new Promise<{ status: number; body: string; cookie?: string }>((resolve, reject) => {
      const h = { ...headers };
      for (const [k, v] of Object.entries(override)) {
        if (v === null) delete h[k];
        else h[k] = v;
      }
      const raw = typeof data === "string" ? data : JSON.stringify(data);
      h["Content-Length"] = String(Buffer.byteLength(raw));
      const req = request(dashboard.baseUrl + "api/" + path, { method, headers: h }, res => {
        const parts: Buffer[] = [];
        res.on("data", part => parts.push(part));
        res.on("end", () => resolve({ status: res.statusCode!, body: Buffer.concat(parts).toString(),
          cookie: res.headers["set-cookie"]?.[0] }));
      });
      req.on("error", reject);
      req.end(raw);
    });
  const auth = await send("auth", { token: dashboard.bootstrapToken });
  assert.equal(auth.status, 200);
  assert.match(auth.cookie!, /HttpOnly/);
  headers.Cookie = auth.cookie!.split(";")[0];
  headers["X-M3T-Proof"] = JSON.parse(auth.body).proof;
  return { dir, dashboard, send };
}

test("broker rejects missing proof, cookie, origin, request header, invalid media types, malformed and oversized bodies", async t => {
  const { dir, send } = await broker(t);
  for (const [path, method] of [["secret", "POST"], ["secret", "DELETE"], ["provider", "POST"], ["provider", "DELETE"], ["discover", "POST"]]) {
    for (const [name, value, status] of [
      ["Host", "bad.example", 403], ["Origin", null, 403], ["Origin", "http://127.0.0.1:1", 403],
      ["X-M3T-Request", null, 403], ["X-M3T-Proof", null, 401], ["X-M3T-Proof", "bad", 401], ["Cookie", null, 401],
      ["Content-Type", null, 415], ["Content-Type", "text/plain", 415],
    ] as const) {
      const result = await send(path, {}, method, { [name]: value });
      assert.equal(result.status, status, [path, method, name].join(" "));
    }
    for (const bad of ["", "{", "[]", { bad: "field" }]) {
      assert.equal((await send(path, bad, method)).status, 400);
    }
    assert.equal((await send(path, "x".repeat(16385), method)).status, 413);
  }
  for (const name of ["app_set_secret", "app_save_provider", "app_open_vault_panel"]) {
    assert.equal((await send("tool", { name, arguments: {} })).status, 403);
  }
  assert.equal((await send("secret", { envName: "AWS_AUTH_TOKEN", value: secret })).status, 400);
  for (const invalid of [{ secretValue: "invalid\nvalue" }, { id: "OPENAI" }, { baseUrl: "http://remote.example" },
    { credentialEnv: undefined }, { label: secret }, { secretValue: 123 }]) {
    const result = await send("provider", { ...relay, secretValue: secret, ...invalid });
    assert.equal(result.status, 400);
    assert.doesNotMatch(result.body, /opaque-/);
  }
  assert.deepEqual(listSecretNames(dir), []);
  assert.equal(existsSync(join(dir, "providers.local.json")), false);
});

test("authenticated broker writes, reports sources, discovers and deletes without returning credentials", async t => {
  const { dir, send } = await broker(t);
  const saved = await send("secret", { envName: key, value: secret });
  assert.equal(saved.status, 200);
  assert.doesNotMatch(saved.body, /opaque-|REDACTED|secretValue/);
  const payload = JSON.parse(saved.body);
  assert.equal(payload.ok, true);
  assert.equal(payload.envName, key);
  assert.equal(payload.source, "vault");
  assert.equal(payload.state.env.secretSources[key], "vault");
  const provider = await send("provider", { ...relay, secretValue: "relay-credential-98765" });
  assert.equal(provider.status, 200, provider.body);
  assert.equal(JSON.parse(provider.body).providerId, relay.id);
  assert.doesNotMatch(provider.body, /relay-credential|opaque-|REDACTED|secretValue/);
  assert.doesNotMatch(readFileSync(join(dir, "providers.local.json"), "utf8"), /relay-credential|secretValue/);
  assert.equal(resolveSecret(dir, relay.credentialEnv), "relay-credential-98765");
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [{ id: "local-model" }] }));
  const scan = await send("discover", {});
  assert.equal(scan.status, 200);
  assert.doesNotMatch(scan.body, /relay-credential|opaque-/);
  assert.equal(JSON.parse(scan.body).discovery.localServices[1].models[0], "local-model");
  assert.equal((await send("secret", { envName: key }, "DELETE")).status, 200);
  assert.equal(hasSecret(dir, key), false);
  const removed = await send("provider", { id: relay.id }, "DELETE");
  assert.equal(removed.status, 200);
  assert.equal(JSON.parse(removed.body).id, relay.id);
  assert.deepEqual(loadProviderCatalog(dir), BUILTIN_PROVIDERS);
  assert.equal(hasSecret(dir, relay.credentialEnv), true);
});

async function mcp(t: TestContext, dir: string, hostMode: "codex" | "antigravity") {
  const server = createServer(dir, { hostMode, depth: 0 });
  const client = new Client({ name: "subscription-test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(a), client.connect(b)]);
  t.after(async () => { await client.close(); await server.close(); });
  return (name: string, args = {}) => client.callTool({ name, arguments: args });
}

test("MCP dashboard and vault panel never return the bootstrap URL, token or URL file", async t => {
  const { dir, dashboard } = await broker(t);
  const codex = await mcp(t, dir, "codex");
  const app = await mcp(t, dir, "antigravity");
  const fallbackCommand = "node scripts/add-subscription.mjs --open-panel";
  for (const result of [await codex("open_dashboard"), await app("app_open_vault_panel")]) {
    assert.deepEqual(result.structuredContent, { opened: false, fallbackCommand });
    assert.ok(JSON.stringify(result.content).includes(fallbackCommand));
    assert.doesNotMatch(JSON.stringify(result), /https?:|#t=|urlFilePath|dashboard-url|token|127\.0\.0\.1/i);
  }
  const url = readFileSync(join(dir, "runtime", "dashboard-url.txt"), "utf8");
  assert.ok(url.startsWith(dashboard.baseUrl + "#t="));
  assert.doesNotMatch(JSON.stringify(await app("open_dashboard")), /https?:|#t=|urlFilePath|dashboard-url/i);
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [] }));
  const scan = await app("app_discover_subscriptions");
  assert.equal((scan.structuredContent as { cliSubscriptions: unknown[] }).cliSubscriptions.length, 3);
  assert.equal((await app("app_apply_preset", { presetId: "cn-coding" })).isError, undefined);
  assert.equal((await app("app_set_secret")).isError, true);
  assert.equal((await codex("app_open_vault_panel")).isError, true);
});

test("MCP redacts historical structured data and SDK validation errors with redaction disabled", async t => {
  const dir = setup(t);
  saveConfig(dir, { security: { redactSecrets: false } });
  const app = await mcp(t, dir, "antigravity");
  const raw = variants.join(" ");
  appendRun(dir, { id: "before", ts: new Date().toISOString(), kind: "advisor", roleLabel: "advisor",
    provider: "lab", model: "model", summary: raw, status: "ok", exitCode: 0, durationMs: 1 }, raw, false);
  setSecret(dir, key, secret);
  clearRuntimeSecrets();
  const detail = await app("app_get_run_detail", { id: "before" });
  assert.equal((detail.structuredContent as { fullOutput: string }).fullOutput, "[REDACTED] [REDACTED] [REDACTED]");
  for (const result of [detail, await app("app_get_state"), await app("app_apply_preset", { presetId: secret })]) {
    assert.doesNotMatch(JSON.stringify(result), /opaque-|tail987/);
  }
});

test("bundled wizard rotates equal-length secrets across processes, rejects argv values and never echoes secrets", t => {
  const dir = setup(t);
  const wizard = (args: string[], input = "", status = 0) => {
    const res = runNode(["scripts/add-subscription.mjs", "--data-dir", dir, ...args], input);
    assert.ifError(res.error);
    assert.equal(res.status, status, res.stderr);
    assert.doesNotMatch(res.stdout + res.stderr, /private-value|argv-password/);
    return res.stdout;
  };
  wizard(["--set-secret", key, "argv-password"], "", 1);
  wizard(["--set-secret", key, "--stdin", "argv-password"], "private-value1", 1);
  wizard(["--set-secret", key, "--stdin"], "private-value1\nprivate-value2", 1);
  assert.equal(hasSecret(dir, key), false);
  wizard(["--set-secret", key, "--stdin"], "private-value1\r\n");
  assert.equal(resolveSecret(dir, key), "private-value1");
  assert.deepEqual(JSON.parse(wizard(["--list-secrets"])), [key]);
  wizard(["--set-secret", key, "--stdin"], "private-value2");
  assert.equal(resolveSecret(dir, key), "private-value2");
  assert.equal(redactSecrets("private-value2"), "[REDACTED]");
  wizard(["--delete-secret", key]);
  assert.deepEqual(JSON.parse(wizard(["--list-secrets"])), []);
  assert.equal(getSecretSource(dir, key), "none");
});
