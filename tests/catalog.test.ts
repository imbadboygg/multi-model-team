import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { applyTeamPreset, saveConfig } from "../src/core/config.js";
import { probeEnvironment } from "../src/core/envprobe.js";
import { BUILTIN_PROVIDERS, TEAM_PRESETS, buildPresetConfig, loadProviderCatalog } from "../src/core/providers/catalog.js";
import { credentialValue, redactSecrets, SENSITIVE_ENV_VARS } from "../src/core/security.js";
import { fixture } from "./helpers.js";

test("20 trusted providers, credential coverage and six self-contained team presets", t => {
  const dir = fixture(t);
  const catalog = loadProviderCatalog(dir);
  assert.deepEqual(catalog.map(p => p.id), [
    "codex-cli", "claude-code", "gemini-cli", "zhipu-coding", "bailian-coding", "volcengine-coding", "kimi-coding",
    "deepseek", "qwen", "kimi", "zhipu", "doubao", "siliconflow", "openai",
    "anthropic", "openrouter", "gemini-api", "ollama", "lmstudio", "clipboard",
  ]);
  for (const p of catalog) {
    assert.equal(p.source, "builtin");
    assert.ok(p.modelSuggestions.includes(p.defaultModel));
    if (p.category === "local") assert.equal(p.apiKeyRequired, false);
    if (p.category.startsWith("cloud") || p.category === "subscription") {
      assert.ok(p.credentialEnv && SENSITIVE_ENV_VARS.includes(p.credentialEnv));
      const raw = "opaque_" + p.id + "_token_00";
      process.env[p.credentialEnv] = raw;
      assert.equal(redactSecrets(raw), "[REDACTED]");
      assert.match(p.baseUrl!, /^https:\/\//);
    }
  }
  catalog[0].modelSuggestions.pop();
  assert.equal(BUILTIN_PROVIDERS[0].modelSuggestions.length, 3);
  assert.equal(TEAM_PRESETS.length, 6);
  for (const preset of TEAM_PRESETS) {
    const config = applyTeamPreset(dir, preset.id);
    assert.deepEqual(config, buildPresetConfig(preset.id));
    for (const binding of Object.values(config.roles)) {
      assert.ok(binding.candidates.length);
      assert.ok(binding.candidates.every(id => config.members.some(m => m.enabled && m.id === id)));
    }
    if (preset.id === "local-free") assert.ok(config.members.every(m => ["ollama", "lmstudio"].includes(m.providerId)));
  }
});

test("local catalog permits HTTP only on exact loopback hosts and isolates invalid or privileged entries", t => {
  const dir = fixture(t);
  const file = join(dir, "providers.local.json");
  const valid = {
    id: "lab", label: "Lab", adapter: "openai-chat", baseUrl: "https://lab.example/v1",
    credentialEnv: "TEST_LOCAL_API_KEY", defaultModel: "model-1",
  };
  const bad = [
    ...["http://example.org", "http://127.1", "http://2130706433", "http://127.0.0.2",
      "http://localhost.example.org", "http://127.0.0.1@other.example",
      "https://:abc@host", "https://user:pass@host/", "https://@host", "https://host/v1?",
      "https://host/v1?a=b", "https://host/v1#anchor", "ftp://example.org", "file:///etc/passwd"]
      .map(baseUrl => ({ baseUrl })),
    ...["PATH", "HOME", "NODE_OPTIONS", "AWS_SECRET_ACCESS_KEY", "AWS_SESSION_TOKEN", "API_KEY", "MY_API_KEY\n"]
      .map(credentialEnv => ({ credentialEnv })),
    { adapter: "claude-cli" }, { adapter: "codex-cli" }, { adapter: "clipboard" },
    { capabilities: ["write-sandbox"] }, { credentialEnv: undefined }, { apiKey: "hidden" },
    { id: "openai" }, { id: "OPENAI" },
  ];
  const entries = [
    ...bad.map((item, i) => ({ ...valid, id: "invalid-" + i, ...item })),
    valid, { ...valid, baseUrl: "https://no-override.example" },
    ...["localhost", "127.0.0.1", "[::1]"].map((host, i) => ({
      id: "loopback" + i, baseUrl: "http://" + host + ":8080/v1", adapter: "anthropic-messages",
      defaultModel: "custom", apiKeyRequired: false,
    })),
  ];
  for (const raw of [entries, { providers: entries }]) {
    writeFileSync(file, JSON.stringify(raw));
    const catalog = loadProviderCatalog(dir);
    assert.deepEqual(catalog.slice(0, 20), BUILTIN_PROVIDERS);
    assert.deepEqual(catalog.slice(20).map(p => p.id), ["lab", "loopback0", "loopback1", "loopback2"]);
    assert.equal(catalog[20].source, "local");
    assert.equal(catalog[20].baseUrl, valid.baseUrl);
    assert.throws(() => saveConfig(dir, { providers: entries }));
    assert.equal(readFileSync(file, "utf8"), JSON.stringify(raw));
  }
  writeFileSync(file, "[");
  assert.deepEqual(loadProviderCatalog(dir), BUILTIN_PROVIDERS);
});

test("exact credential names and role probes distinguish unavailable, fallback, suggestion and read-only modes", t => {
  const dir = fixture(t);
  const env = { dashscope_api_key: "someValue", API_KEY: "fakeOther" };
  assert.equal(credentialValue("DASHSCOPE_API_KEY", env, "win32"), "someValue");
  assert.equal(credentialValue("DASHSCOPE_API_KEY", env, "linux"), undefined);
  assert.equal(credentialValue("GEMINI_API_KEY", env, "win32"), undefined);
  const config = buildPresetConfig("cn-cloud");
  assert.equal(probeEnvironment(config, dir).roles.advisor.capabilityMode, "unavailable");
  process.env.DEEPSEEK_API_KEY = "opaqueDeepseekValue";
  const probe = probeEnvironment(config, dir);
  assert.equal(probe.roles.advisor.activeMemberId, "deepseek");
  assert.equal(probe.roles.advisor.status, "degraded");
  assert.equal(probe.roles.worker.capabilityMode, "suggest");
  assert.equal(probe.roles.reviewer.capabilityMode, "read-only");
  assert.equal(probe.detectedCredentials.DEEPSEEK_API_KEY, true);
  assert.doesNotMatch(JSON.stringify(probe), /opaqueDeepseekValue/);
});
