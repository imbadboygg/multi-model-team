import assert from "node:assert/strict";
import childProcess, { type SpawnOptions, type SpawnSyncOptionsWithStringEncoding } from "node:child_process";
import { EventEmitter } from "node:events";
import fs, { chmodSync, existsSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { test, type TestContext } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { startDashboardServer } from "../src/codex/dashboard-server.js";
import { CliLoginBusyError, createCliLoginManager } from "../src/core/cli-login.js";
import { applyTeamPreset, saveConfig } from "../src/core/config.js";
import { discoverLocalSubscriptions, findGeminiExecutable, probeEnvironment } from "../src/core/envprobe.js";
import { probeSingleMember } from "../src/core/health.js";
import { buildPresetConfig, BUILTIN_PROVIDERS, loadProviderCatalog, removeLocalProvider,
  saveLocalProvider, validEndpoint } from "../src/core/providers/catalog.js";
import { buildChildEnv, claude, gemini } from "../src/core/providers/cli.js";
import { runAdvisor, runWorker } from "../src/core/providers/engine.js";
import { chat } from "../src/core/providers/http.js";
import { systemProgram } from "../src/core/runner.js";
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

test("vault detects an in-place ciphertext change even when filesystem metadata is identical", t => {
  const dir = setup(t);
  setSecret(dir, key, secret);
  const file = join(dir, "secrets.vault.json");
  const lstat = fs.lstatSync;
  const original = lstat(file);
  const mock = t.mock.method(fs, "lstatSync", (path: string, opts: fs.StatOptions) =>
    path === file ? original : lstat(path, opts));
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  assert.equal(resolveSecret(dir, key), secret);
  const changed = JSON.parse(readFileSync(file, "utf8"));
  changed.tag = Buffer.alloc(16).toString("base64");
  writeFileSync(file, JSON.stringify(changed) + "\n");
  assert.equal(statSync(file).size, original.size);
  assert.throws(() => resolveSecret(dir, key), /authenticate/);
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

test("only built-ins link to the exact official HTTPS key consoles", t => {
  const dir = setup(t);
  const expected = {
    "gemini-cli": "https://aistudio.google.com/apikey",
    "gemini-api": "https://aistudio.google.com/apikey",
    "zhipu-coding": "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    zhipu: "https://bigmodel.cn/usercenter/proj-mgmt/apikeys",
    "bailian-coding": "https://bailian.console.aliyun.com/?tab=coding-plan",
    qwen: "https://bailian.console.aliyun.com/?tab=model#/api-key",
    "volcengine-coding": "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey",
    doubao: "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey",
    "kimi-coding": "https://www.kimi.com/code",
    kimi: "https://platform.moonshot.cn/console/api-keys",
    deepseek: "https://platform.deepseek.com/api_keys",
    siliconflow: "https://cloud.siliconflow.cn/account/ak",
    openai: "https://platform.openai.com/api-keys",
    anthropic: "https://console.anthropic.com/settings/keys",
    openrouter: "https://openrouter.ai/keys",
  };
  const links: Record<string, string> = {};
  for (const { id, keyConsoleUrl } of BUILTIN_PROVIDERS) {
    if (keyConsoleUrl === undefined) continue;
    const url = new URL(keyConsoleUrl);
    assert.match(keyConsoleUrl, /^https:\/\/[^/@\\\s]+\/[^\s\\]*$/);
    assert.equal(url.href, keyConsoleUrl);
    assert.equal(url.protocol, "https:");
    assert.equal(url.username + url.password + url.port, "");
    links[id] = keyConsoleUrl;
  }
  assert.deepEqual(links, expected);
  assert.equal(byId("claude-code").loginCommand, "claude auth login");
  for (const keyConsoleUrl of ["https://evil.example/", expected.openai, "javascript:alert(1)"]) {
    const entry = { ...relay, keyConsoleUrl };
    assert.throws(() => saveLocalProvider(dir, entry), /Invalid local provider/);
    writeFileSync(join(dir, "providers.local.json"), JSON.stringify([entry]));
    assert.deepEqual(loadProviderCatalog(dir), BUILTIN_PROVIDERS);
  }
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

test("Claude DeepSeek bridge settings.json does not falsely mark official Claude subscription ready or added", async t => {
  const dir = setup(t);
  process.env.CLAUDE_BIN = process.execPath;
  mkdirSync(join(dir, ".claude"), { recursive: true });
  writeFileSync(join(dir, ".claude", "settings.json"), JSON.stringify({
    env: { ANTHROPIC_BASE_URL: "https://api.deepseek.com/anthropic", ANTHROPIC_AUTH_TOKEN: "ds-bridge-token" },
  }));
  t.mock.method(globalThis, "fetch", async () => { throw new Error("offline"); });
  const env = probeEnvironment(DEFAULT_CONFIG, dir);
  assert.equal(env.claudeLoggedIn, false);
  assert.equal(env.claudeUsesDeepSeek, true);
  assert.equal(env.members.find(m => m.memberId === "deepseek-cli")?.status, "ready");
  const scan = await discoverLocalSubscriptions(dir, DEFAULT_CONFIG);
  const claudeItem = scan.cliSubscriptions.find(c => c.providerId === "claude-code");
  assert.equal(claudeItem?.installed, true);
  assert.equal(claudeItem?.loggedIn, false);
  assert.equal(claudeItem?.alreadyInMembers, false);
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

function loginSpawner(autoSpawn = true) {
  const makeChild = () => Object.assign(new childProcess.ChildProcess(), {
    stdout: new PassThrough(), stderr: new PassThrough(), kills: 0,
    kill() { this.kills++; return true; },
  });
  const calls: { command: string; args: string[]; options: SpawnOptions; child: ReturnType<typeof makeChild> }[] = [];
  function spawnFn(command: string, args: string[], options: SpawnOptions) {
    const child = makeChild();
    calls.push({ command, args, options, child });
    if (autoSpawn) queueMicrotask(() => child.emit("spawn"));
    return child;
  }
  return { calls, spawnFn };
}

test("CLI login validates before lookup, coalesces concurrent starts and isolates child credentials", async t => {
  const dir = setup(t);
  process.env.CODEX_HOME = join(dir, "codex-home");
  process.env.GEMINI_CLI_HOME = join(dir, "gemini-home");
  process.env.OPENAI_API_KEY = process.env.ANTHROPIC_AUTH_TOKEN = process.env.GEMINI_API_KEY = secret;
  process.env.TEST_LOCAL_API_TOKEN = process.env.M3T_TEST_UNRELATED = secret;
  setSecret(dir, key, secret);
  const { spawnFn, calls } = loginSpawner();
  let lookups = 0;
  const codexPath = join(dir, "Codex CLI", "codex.cmd");
  const claudePath = join(dir, "Claude Code", "claude.bat");
  const manager = createCliLoginManager(dir, {
    spawnFn, findBinaries: dataDir => { lookups++; assert.equal(dataDir, dir); return { codexPath, claudePath }; },
  });
  t.after(manager.dispose);
  const idle = { status: "idle", providerId: null, startedAt: null, finishedAt: null, message: "" };
  assert.deepEqual(manager.getStatus(), idle);
  for (const id of [null, {}, ["codex-cli"], "__proto__", "constructor", "openai", "claude-cli", "gemini-api",
    "CODEX-CLI", "codex-cli ", "codex-cli & echo", process.execPath]) {
    await assert.rejects(manager.start(id), /官方/);
  }
  assert.equal(lookups, 0);
  assert.deepEqual(manager.getStatus(), idle);

  const first = manager.start("codex-cli");
  const same = manager.start("codex-cli");
  await assert.rejects(manager.start("claude-code"), CliLoginBusyError);
  const running = await first;
  assert.equal(running.status, "running");
  assert.equal(running.providerId, "codex-cli");
  assert.ok(Date.parse(running.startedAt!));
  assert.equal(running.finishedAt, null);
  assert.deepEqual(await same, running);
  running.message = "mutated";
  assert.notEqual(manager.getStatus().message, running.message);
  assert.equal(lookups, 1);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.env?.CODEX_HOME, process.env.CODEX_HOME);
  assert.equal(calls[0].options.env?.GEMINI_CLI_HOME, undefined);
  calls[0].child.emit("exit", 0);
  assert.equal(manager.getStatus().status, "succeeded");
  assert.ok(Date.parse(manager.getStatus().finishedAt!));
  assert.equal((await manager.start("claude-code")).status, "running");
  calls[0].child.emit("close", 1);
  assert.equal(manager.getStatus().status, "running");
  assert.equal(manager.getStatus().providerId, "claude-code");
  assert.equal(calls[1].options.env?.CODEX_HOME, undefined);
  calls[1].child.emit("close", 1);
  assert.equal(manager.getStatus().status, "failed");
  assert.equal(calls.length, 2);
  for (const [i, { command, args, options }] of calls.entries()) {
    const bin = i === 0 ? codexPath : claudePath;
    const flags = i === 0 ? ["login"] : ["auth", "login"];
    if (process.platform === "win32") {
      assert.equal(command, systemProgram("cmd.exe"));
      assert.deepEqual(args, ["/d", "/c", bin, ...flags]);
    } else {
      assert.equal(command, bin);
      assert.deepEqual(args, flags);
      assert.equal(options.detached, true);
    }
    assert.equal(options.shell, false);
    assert.deepEqual(options.stdio, ["ignore", "pipe", "pipe"]);
    assert.equal(options.env?.HOME, dir);
    for (const name of [...SENSITIVE_ENV_VARS, "TEST_LOCAL_API_TOKEN", "M3T_TEST_UNRELATED", "NODE_OPTIONS", "HTTPS_PROXY"]) {
      assert.equal(options.env?.[name], undefined, name);
    }
    assert.doesNotMatch(JSON.stringify(options), /opaque-/);
  }
});

test("CLI login only returns complete official OAuth links, never CLI output or secret-bearing URLs", async t => {
  const dir = setup(t);
  registerRuntimeSecret(secret);
  const { spawnFn, calls } = loginSpawner();
  const manager = createCliLoginManager(dir, { spawnFn, findBinaries: () => ({ codexPath: process.execPath }) });
  t.after(manager.dispose);
  for (const url of [
    "https://auth.openai.com/oauth/authorize?client_id=example&code_challenge=abc&redirect_uri=http%3A%2F%2Flocalhost%3A1455",
    "https://chatgpt.com/codex/device", "https://claude.ai/oauth/authorize?code=true&response_type=code&state=xyz",
    "https://claude.com/cai/oauth/authorize?code=true", "https://platform.claude.com/oauth/authorize?code=true",
    "https://console.anthropic.com/oauth/authorize", "https://accounts.google.com/o/oauth2/v2/auth",
  ]) {
    await manager.start("codex-cli");
    const child = calls.at(-1)!.child;
    child.stdout.write([
      secret, "Bearer never-broadcast-me", "sk-test-not-for-display", "http://auth.openai.com/oauth/authorize",
      "https://evil.example/", "https://auth.openai.com.evil.example/oauth", "https://evil.example/?next=https://claude.ai/oauth",
      "https://evil.example@auth.openai.com/oauth", "https://@auth.openai.com/oauth", "https://claude.ai:443/oauth",
      "https://auth.openai.com@evil.example/login", "https://claude.ai\\@evil.example/login",
      "https://%63laude.ai/oauth", "https://chatgpt.com/help", "https://claude.ai/oauth?access_token=private",
      "https://claude.ai/oauth?code=private", "https://claude.ai/oauth#token=private", "https://claude.ai/oauth?bad=%zz",
      "https://claude.ai/oauth?state=" + encodeURIComponent(secret), "https://auth.open",
    ].join("\n"));
    child.stderr.write("ai.com/oauth\n");
    assert.equal(manager.getStatus().verificationUrl, undefined);
    const stream = calls.length % 2 ? child.stdout : child.stderr;
    stream.write("\nOpen \x1b[32m" + url.slice(0, 12));
    // Partial chunk without newline must not surface a truncated URL while running.
    stream.write(url.slice(12, Math.min(url.length, 36)));
    assert.equal(manager.getStatus().verificationUrl, undefined);
    stream.write(url.slice(Math.min(url.length, 36)) + "\x1b[0m\n");
    const status = manager.getStatus();
    assert.equal(status.verificationUrl, url);
    assert.doesNotMatch(JSON.stringify(status), /opaque-|never-broadcast|sk-test|evil\.example|private/);
    assert.deepEqual(await manager.start("codex-cli"), status);
    child.emit("exit", 0);
    assert.equal(manager.getStatus().verificationUrl, undefined);
  }
  assert.equal(calls.length, 7);
});

test("CLI login caps combined stdout and stderr at 16 KiB and drops a truncated URL", async t => {
  const dir = setup(t);
  const { spawnFn, calls } = loginSpawner();
  const manager = createCliLoginManager(dir, { spawnFn, findBinaries: () => ({ claudePath: process.execPath }) });
  t.after(manager.dispose);
  await manager.start("claude-code");
  const child = calls[0].child;
  child.stdout.write("é".repeat(4096));
  child.stderr.write(" ".repeat(8192 - 32) + "https://claude.ai/oauth/authorize?state=long");
  child.stdout.write("\nhttps://claude.ai/oauth\n");
  assert.equal(manager.getStatus().verificationUrl, undefined);
  child.emit("exit", null, "SIGTERM");
  assert.equal(manager.getStatus().status, "failed");
});

test("Gemini launches an independent terminal with a fixed command and explicit /auth guidance", async t => {
  const dir = setup(t);
  process.env.GEMINI_API_KEY = secret;
  process.env.GEMINI_CLI_HOME = join(dir, "gemini-home");
  const geminiPath = join(dir, "Gemini CLI", "gemini.cmd");
  const { spawnFn, calls } = loginSpawner();
  const manager = createCliLoginManager(dir, { spawnFn, findBinaries: () => ({ geminiPath }) });
  t.after(manager.dispose);
  const opening = manager.start("gemini-cli");
  assert.equal(manager.getStatus().status, "running");
  const status = await opening;
  assert.equal(status.status, "opened_terminal");
  assert.equal(status.message, "已在独立终端打开 Gemini CLI，请在终端内输入 /auth 登录（个人账号更推荐直接配置 GEMINI_API_KEY）。");
  assert.ok(status.finishedAt);
  const { command, args, options, child } = calls[0];
  assert.equal(options.shell, false);
  assert.equal(options.stdio, "ignore");
  assert.equal(options.env?.GEMINI_API_KEY, undefined);
  assert.equal(options.env?.GEMINI_CLI_HOME, process.env.GEMINI_CLI_HOME);
  if (process.platform === "win32") {
    assert.equal(command, systemProgram("cmd.exe"));
    assert.equal(options.windowsHide, false);
    assert.equal(options.env?.M3T_LOGIN_BIN, geminiPath);
    assert.deepEqual(args, ["/d", "/v:off", "/c", 'start "Gemini CLI Login" /wait "%M3T_LOGIN_BIN%"']);
  } else {
    assert.equal(args.at(-1), geminiPath);
    assert.ok(command === "/usr/bin/open" || command === "x-terminal-emulator");
  }
  child.emit("close", 0);
  assert.deepEqual(manager.getStatus(), status);
  await manager.start("gemini-cli");
  calls[1].child.emit("exit", 1);
  assert.equal(manager.getStatus().status, "failed");
  await manager.start("gemini-cli");
  manager.dispose();
  assert.deepEqual(calls.map(c => c.child.kills), [0, 0, 1]);
});

test("CLI login handles absent or unsafe binaries, thrown spawn errors and asynchronous errors safely", async t => {
  const dir = setup(t);
  const { spawnFn, calls } = loginSpawner();
  const manager = createCliLoginManager(dir, {
    findBinaries: () => ({ codexPath: "relative.cmd", claudePath: process.platform === "win32"
      ? join(dir, "bad&echo.cmd") : null }),
    spawnFn,
  });
  for (const id of ["gemini-cli", "codex-cli", "claude-code"]) {
    assert.equal((await manager.start(id)).status, "failed");
  }
  assert.equal(calls.length, 0);
  const findBinaries = () => ({ codexPath: process.execPath, geminiPath: process.execPath });
  const thrown = createCliLoginManager(dir, { findBinaries, spawnFn: () => { throw new Error(secret); } });
  assert.equal((await thrown.start("codex-cli")).status, "failed");
  assert.doesNotMatch(JSON.stringify(thrown.getStatus()), /opaque-/);
  const failing = loginSpawner(false);
  const asyncError = createCliLoginManager(dir, { findBinaries, spawnFn: failing.spawnFn });
  t.after(asyncError.dispose);
  for (const id of ["codex-cli", "gemini-cli"]) {
    const starting = asyncError.start(id);
    const child = failing.calls.at(-1)!.child;
    child.emit("error", new Error(secret));
    child.emit("close", -1);
    assert.equal((await starting).status, "failed");
    assert.ok(asyncError.getStatus().finishedAt);
    assert.doesNotMatch(JSON.stringify(asyncError.getStatus()), /opaque-/);
  }
  const running = asyncError.start("codex-cli");
  const child = failing.calls.at(-1)!.child;
  child.emit("spawn");
  assert.equal((await running).status, "running");
  child.stderr.emit("error", new Error(secret));
  assert.equal(child.kills, 1);
  assert.equal(asyncError.getStatus().status, "failed");
  assert.doesNotMatch(JSON.stringify(asyncError.getStatus()), /opaque-/);
});

test("CLI login times out after three minutes, ignores late events and disposes pending starts once", async t => {
  const dir = setup(t);
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { spawnFn, calls } = loginSpawner();
  const findBinaries = () => ({ codexPath: process.execPath });
  const manager = createCliLoginManager(dir, { findBinaries, spawnFn });
  await manager.start("codex-cli");
  t.mock.timers.tick(179_999);
  assert.equal(manager.getStatus().status, "running");
  t.mock.timers.tick(1);
  assert.equal(calls[0].child.kills, 1);
  assert.equal(manager.getStatus().status, "failed");
  assert.match(manager.getStatus().message, /超时/);
  const pending = manager.start("codex-cli");
  calls[0].child.emit("exit", 0);
  assert.equal(manager.getStatus().status, "running");
  manager.dispose();
  manager.dispose();
  assert.equal((await pending).status, "failed");
  calls[1].child.emit("exit", 0);
  assert.equal(manager.getStatus().status, "failed");
  await assert.rejects(manager.start("codex-cli"), /关闭/);
  const fast = createCliLoginManager(dir, { findBinaries, spawnFn, timeoutMs: 25 });
  await fast.start("codex-cli");
  t.mock.timers.tick(25);
  assert.match(fast.getStatus().message, /超时/);
  t.mock.timers.tick(180_000);
  assert.deepEqual(calls.map(c => c.child.kills), [1, 1, 1]);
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
      if (!h["Transfer-Encoding"]) h["Content-Length"] = String(Buffer.byteLength(raw));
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
  for (const [path, method] of [["secret", "POST"], ["secret", "DELETE"], ["provider", "POST"], ["provider", "DELETE"],
    ["discover", "POST"], ["cli-login", "POST"], ["cli-login-status", "POST"]]) {
    for (const [name, value, status] of [
      ["Host", "bad.example", 403], ["Origin", null, 403], ["Origin", "http://127.0.0.1:1", 403],
      ["X-M3T-Request", null, 403], ["X-M3T-Request", "0", 403], ["X-M3T-Proof", null, 401],
      ["X-M3T-Proof", "bad", 401], ["Cookie", null, 401], ["Cookie", "m3t_dash_sid=bad", 401],
      ["Content-Type", null, 415], ["Content-Type", "text/plain", 415],
    ] as const) {
      const result = await send(path, path === "cli-login" ? { providerId: "codex-cli" } : {}, method, { [name]: value });
      assert.equal(result.status, status, [path, method, name].join(" "));
    }
    for (const bad of ["", "{", "[]", { bad: "field" }]) {
      assert.equal((await send(path, bad, method)).status, 400);
    }
    assert.equal((await send(path, "x".repeat(16385), method)).status, 413);
  }
  for (const name of ["app_set_secret", "app_save_provider", "app_open_vault_panel",
    "cli-login", "cli-login-status", "app_cli_login", "app_cli_login_status"]) {
    assert.equal((await send("tool", { name, arguments: {} })).status, 403);
  }
  assert.equal((await send("secret", { envName: "AWS_AUTH_TOKEN", value: secret })).status, 400);
  for (const invalid of [{ secretValue: "invalid\nvalue" }, { id: "OPENAI" }, { baseUrl: "http://remote.example" },
    { credentialEnv: undefined }, { label: secret }, { secretValue: 123 }, { keyConsoleUrl: "https://evil.example/" }]) {
    const result = await send("provider", { ...relay, secretValue: secret, ...invalid });
    assert.equal(result.status, 400);
    assert.doesNotMatch(result.body, /opaque-/);
  }
  assert.deepEqual(listSecretNames(dir), []);
  assert.equal(existsSync(join(dir, "providers.local.json")), false);
});

test("login broker rejects extra fields, untrusted IDs, other methods and bodies over 4 KiB before spawning", async t => {
  const { dashboard, send } = await broker(t);
  const { spawnFn, calls } = loginSpawner();
  const mock = t.mock.method(childProcess, "spawn", spawnFn);
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  process.env.M3T_CODEX_PATH = process.execPath;
  const valid = { providerId: "codex-cli" };
  for (const body of [{}, { providerId: "gemini-api" }, { providerId: ["codex-cli"] }, { providerId: null },
    { providerId: secret }, { ...valid, path: secret }, { ...valid, bin: process.execPath },
    { ...valid, command: "other" }, { ...valid, args: ["--with-api-key"] }, { ...valid, env: { PATH: secret } }]) {
    const result = await send("cli-login", body);
    assert.equal(result.status, 400);
    assert.doesNotMatch(result.body, /opaque-|with-api-key/);
  }
  assert.equal((await send("cli-login-status", valid)).status, 400);
  for (const path of ["cli-login", "cli-login-status"]) {
    const body = path === "cli-login" ? valid : {};
    const alias = "localhost:" + dashboard.port;
    assert.equal((await send(path, body, "POST", { Host: alias, Origin: "http://" + alias })).status, 401);
    for (const method of ["GET", "DELETE", "PUT"]) assert.equal((await send(path, body, method)).status, 404);
    const oversized = JSON.stringify(body).padEnd(4097);
    assert.equal((await send(path, oversized)).status, 413);
    assert.equal((await send(path, oversized, "POST", { "Transfer-Encoding": "chunked" })).status, 413);
  }
  assert.equal(calls.length, 0);
});

test("authenticated login broker coalesces requests, refreshes discovery and state, redacts and cancels on close", async t => {
  const { dir, dashboard, send } = await broker(t);
  const { spawnFn, calls } = loginSpawner();
  const mock = t.mock.method(childProcess, "spawn", spawnFn);
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });
  t.mock.method(globalThis, "fetch", async () => Response.json({ data: [] }));
  process.env.M3T_CODEX_PATH = process.env.M3T_CLAUDE_PATH = process.env.M3T_GEMINI_PATH = process.execPath;
  saveConfig(dir, { security: { redactSecrets: false } });
  appendRun(dir, { id: "old", ts: new Date().toISOString(), kind: "advisor", roleLabel: "advisor",
    provider: "lab", model: "demo", summary: secret, status: "ok", exitCode: 0, durationMs: 1 }, secret, false);
  setSecret(dir, key, secret);
  clearRuntimeSecrets();
  const post = async (path: string, body: object) => {
    const response = await send(path, JSON.stringify(body).padEnd(4096), "POST",
      { "Content-Type": "application/json; charset=utf-8" });
    assert.equal(response.status, 200, response.body);
    assert.doesNotMatch(response.body, /opaque-|tail987|never-echo|evil\.example/);
    const payload = JSON.parse(response.body);
    assert.equal(payload.ok, true);
    assert.equal(payload.state.recentRuns[0].summary, "[REDACTED]");
    assert.equal(payload.state.providers.find((p: { id: string }) => p.id === "openai").keyConsoleUrl, byId("openai").keyConsoleUrl);
    return payload;
  };
  const poll = () => post("cli-login-status", {});
  const start = (providerId: string) => post("cli-login", { providerId });
  assert.equal((await poll()).login.status, "idle");
  assert.equal(calls.length, 0);
  for (const [index, [id, flag, folder, file]] of [
    ["codex-cli", "codexLoggedIn", ".codex", "auth.json"],
    ["claude-code", "claudeLoggedIn", ".claude", ".credentials.json"],
    ["gemini-cli", "geminiLoggedIn", ".gemini", "oauth_creds.json"],
  ].entries()) {
    const result = await start(id);
    const terminal = id === "gemini-cli";
    assert.equal(result.login.status, terminal ? "opened_terminal" : "running");
    assert.equal(result.login.providerId, id);
    assert.equal(result.state.env[flag], false);
    assert.equal(result.discovery, undefined);
    const { child, command, args } = calls[index];
    if (!terminal) {
      assert.equal(command, process.execPath);
      assert.deepEqual(args, id === "codex-cli" ? ["login"] : ["auth", "login"]);
      assert.deepEqual((await start(id)).login, result.login);
      const busy = await send("cli-login", { providerId: "gemini-cli" });
      assert.equal(busy.status, 409);
      assert.match(busy.body, /正在登录/);
      const url = id === "codex-cli" ? "https://auth.openai.com/oauth/authorize" : "https://claude.ai/oauth/authorize";
      child.stderr.write(secret + "\nnever-echo https://evil.example/\n" + url + "\n");
      const running = await poll();
      assert.equal(running.login.verificationUrl, url);
      assert.equal(running.state.env[flag], false);
    }
    assert.equal(calls.length, index + 1);
    mkdirSync(join(dir, folder), { recursive: true });
    writeFileSync(join(dir, folder, file), "never-echo");
    child.emit("exit", 0);
    const updated = await poll();
    assert.equal(updated.login.status, terminal ? "opened_terminal" : "succeeded");
    assert.equal(updated.login.verificationUrl, undefined);
    assert.equal(updated.state.env[flag], true);
    const cli = updated.discovery.cliSubscriptions.find((c: { providerId: string }) => c.providerId === id);
    assert.equal(cli.loggedIn, true);
    assert.equal(cli.installed, true);
  }
  await start("codex-cli");
  await dashboard.close();
  assert.deepEqual(calls.map(c => c.child.kills), [0, 0, 0, 1]);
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
  const { tools } = await client.listTools();
  assert.deepEqual(tools.filter(tool => /login|secret|write_vault/i.test(tool.name)), []);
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

test("relay broker rejects colliding credentialEnv names and rolls back secret when catalog save fails", async t => {
  const { dir, send } = await broker(t);
  // Collides with built-in provider or CLI reserved env vars (including CODEX_API_KEY / ANTHROPIC_AUTH_TOKEN)
  setSecret(dir, "CODEX_API_KEY", "cli-secret-codex");
  setSecret(dir, "ANTHROPIC_AUTH_TOKEN", "cli-secret-anthropic");
  for (const reserved of ["OPENAI_API_KEY", "CODEX_API_KEY", "ANTHROPIC_AUTH_TOKEN"]) {
    const hit = await send("provider", { ...relay, credentialEnv: reserved });
    assert.equal(hit.status, 400, reserved);
  }
  assert.equal(hasSecret(dir, "OPENAI_API_KEY"), false);

  // Defense-in-depth: HTTP chat() also refuses local relays pointing at reserved CLI/built-in credentials
  const blockedChat = await chat({
    dataDir: dir,
    provider: {
      ...relay,
      source: "local",
      labelEn: "Lab relay",
      adapter: "openai-chat",
      category: "subscription",
      credentialEnv: "CODEX_API_KEY",
      modelSuggestions: ["lab-model"],
      capabilities: [],
    },
    model: "lab-model", system: "", task: "hi", timeoutSec: 2,
  });
  assert.equal(blockedChat.status, "error");

  // New relay cannot silently bind an existing vault secret
  setSecret(dir, "EXISTING_VAULT_API_KEY", "pre-existing-vault-secret");
  const bindVaultHit = await send("provider", { ...relay, id: "bind-vault", credentialEnv: "EXISTING_VAULT_API_KEY" });
  assert.equal(bindVaultHit.status, 400);

  // Collides with active host process.env variable
  process.env.HOST_EXISTING_API_KEY = "host-val";
  const hostHit = await send("provider", { ...relay, credentialEnv: "HOST_EXISTING_API_KEY", secretValue: "val-2" });
  assert.equal(hostHit.status, 400);
  assert.equal(getSecretSource(dir, "HOST_EXISTING_API_KEY"), "env");
  assert.equal(listSecretNames(dir).includes("HOST_EXISTING_API_KEY"), false);

  // Save first relay cleanly, then reject createOnly duplicate ID, duplicate credentialEnv, and endpoint change without new secret
  const ok1 = await send("provider", { ...relay, createOnly: true, secretValue: "relay-1-secret" });
  assert.equal(ok1.status, 200, ok1.body);
  const dupId = await send("provider", { ...relay, createOnly: true, label: "Plan-A", baseUrl: "https://other.example/v1", secretValue: "relay-other" });
  assert.equal(dupId.status, 400);
  assert.equal(resolveSecret(dir, relay.credentialEnv), "relay-1-secret");
  const endpointSwapNoKey = await send("provider", { ...relay, baseUrl: "https://hijack.example/v1" });
  assert.equal(endpointSwapNoKey.status, 400);
  const dupRelay = await send("provider", {
    ...relay, id: "test-relay-2", label: "Lab relay 2", secretValue: "relay-2-secret",
  });
  assert.equal(dupRelay.status, 400);
  assert.equal(resolveSecret(dir, relay.credentialEnv), "relay-1-secret");

  // Roll back newly created secret when providers.local.json is corrupted
  writeFileSync(join(dir, "providers.local.json"), "{corrupt");
  const failedSave = await send("provider", {
    ...relay, id: "test-relay-3", credentialEnv: "TEST_ROLLBACK_API_KEY", secretValue: "should-rollback",
  });
  assert.equal(failedSave.status, 400);
  assert.equal(hasSecret(dir, "TEST_ROLLBACK_API_KEY"), false);
});

test("official Claude subscription never bills ANTHROPIC_API_KEY even without .credentials.json and Codex installer forwards CLI config dirs", async t => {
  const dir = setup(t);
  const customClaudeDir = join(dir, "custom-claude");
  const customGeminiHome = join(dir, "custom-gemini-home");
  mkdirSync(customClaudeDir, { recursive: true });
  mkdirSync(join(customGeminiHome, ".gemini"), { recursive: true });
  writeFileSync(join(customGeminiHome, ".gemini", "oauth_creds.json"), '{"oauth":"ok"}');
  process.env.CLAUDE_CONFIG_DIR = customClaudeDir;
  process.env.GEMINI_CLI_HOME = customGeminiHome;
  process.env.CLAUDE_BIN = process.execPath;
  process.env.M3T_GEMINI_PATH = process.execPath;
  process.env.ANTHROPIC_API_KEY = "should-not-bill-api";
  process.env.ANTHROPIC_AUTH_TOKEN = "should-not-bill-token";

  // Without .credentials.json, standalone ANTHROPIC_API_KEY must NOT mark official Claude CLI subscription logged in
  const envBeforeOAuth = probeEnvironment(DEFAULT_CONFIG, dir);
  assert.equal(envBeforeOAuth.claudeLoggedIn, false);
  assert.equal(envBeforeOAuth.geminiLoggedIn, true);

  // Even without .credentials.json (e.g. macOS Keychain OAuth), claude() must NEVER inject ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN
  const spawnEnvs: Array<Record<string, string | undefined>> = [];
  const mock = t.mock.method(childProcess, "spawn", (_cmd: string, _args: string[], opts: SpawnOptions) => {
    spawnEnvs.push({ ...(opts.env as Record<string, string | undefined>) });
    const child = Object.assign(new EventEmitter(), {
      stdout: new PassThrough(), stderr: new PassThrough(), stdin: new PassThrough(),
    });
    child.stdin.resume();
    child.stdin.on("end", () => {
      child.stdout.end("OK");
      child.emit("close", 0);
    });
    return child;
  });
  syncBuiltinESMExports();
  t.after(() => { mock.mock.restore(); syncBuiltinESMExports(); });

  const claudeKeychainRes = await claude({
    command: process.execPath, system: "", task: "hello", model: "sonnet", timeoutSec: 5, dataDir: dir,
  });
  assert.equal(claudeKeychainRes.status, "ok");
  assert.equal(spawnEnvs[0].ANTHROPIC_API_KEY, undefined);
  assert.equal(spawnEnvs[0].ANTHROPIC_AUTH_TOKEN, undefined);
  assert.equal(spawnEnvs[0].CLAUDE_CONFIG_DIR, customClaudeDir);

  // Now create .credentials.json -> claudeLoggedIn becomes true
  writeFileSync(join(customClaudeDir, ".credentials.json"), '{"oauth":"ok"}');
  assert.equal(probeEnvironment(DEFAULT_CONFIG, dir).claudeLoggedIn, true);

  // CLI login manager forwards CLAUDE_CONFIG_DIR when starting claude-code login
  const { spawnFn, calls: loginCalls } = loginSpawner();
  const manager = createCliLoginManager(dir, { spawnFn, findBinaries: () => ({ claudePath: process.execPath }) });
  t.after(manager.dispose);
  await manager.start("claude-code");
  assert.equal(loginCalls[0].options.env?.CLAUDE_CONFIG_DIR, customClaudeDir);
  loginCalls[0].child.emit("exit", 0);

  const geminiRes = await gemini({
    command: process.execPath, prompt: "hello", model: "gemini-2.5-pro", timeoutSec: 5, dataDir: dir,
  });
  assert.equal(geminiRes.status, "ok");
  assert.equal(spawnEnvs[1].GEMINI_CLI_HOME, customGeminiHome);

  // B4 installer forwarding check: Codex MCP installer must forward CODEX_HOME, CLAUDE_CONFIG_DIR, GEMINI_CLI_HOME
  const installerSource = readFileSync(join(process.cwd(), "scripts", "install-codex.mjs"), "utf8");
  for (const dirVar of ["CODEX_HOME", "CLAUDE_CONFIG_DIR", "GEMINI_CLI_HOME"]) {
    assert.match(installerSource, new RegExp(`"${dirVar}"`));
  }
});
