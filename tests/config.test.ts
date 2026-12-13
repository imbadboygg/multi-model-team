import assert from "node:assert/strict";
import { test } from "node:test";
import { join, resolve } from "node:path";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { applyTeamPreset, loadConfig, loadConfigBundle, localPaths, resolveDataDir, saveConfig } from "../src/core/config.js";
import { DEFAULT_CONFIG, type LegacyPluginConfigV1 } from "../src/shared/types.js";
import { fixture } from "./helpers.js";

test("CLI data directory takes precedence over environment and platform defaults", t => {
  const home = fixture(t);
  const root = process.platform === "win32" ? home : process.platform === "darwin"
    ? join(home, "Library", "Application Support") : join(home, ".config");
  assert.equal(resolveDataDir(), join(root, "multi-model-team"));
  process.env.M3T_DATA_DIR = "env-dir";
  assert.equal(resolveDataDir(), resolve("env-dir"));
  assert.equal(resolveDataDir("cli-dir"), resolve("cli-dir"));
});

test("applies defaults, disk and environment in order without persisting overrides", t => {
  const dir = fixture(t);
  assert.deepEqual(loadConfig(dir), DEFAULT_CONFIG);
  const editable = structuredClone(DEFAULT_CONFIG);
  Object.assign(editable.members[0], { model: "disk", effort: "medium" });
  editable.ui.locale = "en";
  const config = saveConfig(dir, editable);
  assert.equal(config.members[0].timeoutSec, 0);
  process.env.M3T_GPT_MODEL = "override";
  process.env.M3T_DEEPSEEK_MODEL = "different";
  process.env.M3T_GPT_EFFORT = "low";
  process.env.M3T_GPT_TIMEOUT_SEC = "17";
  process.env.M3T_DEEPSEEK_ENABLED = "false";
  process.env.M3T_REDACT_SECRETS = "nope";
  const reviewer = { ...config.roles.reviewer, maxReviewRounds: 3 };
  const effective = saveConfig(dir, { roles: { reviewer } });
  assert.deepEqual(loadConfig(dir), effective);
  assert.equal(effective.members[0].model, "override");
  assert.equal(effective.members[0].effort, "low");
  assert.equal(effective.members[0].timeoutSec, 17);
  assert.equal(effective.members[2].model, "different");
  assert.equal(effective.members[2].enabled, false);
  assert.equal(effective.security.redactSecrets, true);
  process.env.M3T_GPT_PROVIDER = "openai-api";
  process.env.M3T_REDACT_SECRETS = "false";
  process.env.M3T_LOCALE = "zh-CN";
  const echoed = loadConfig(dir);
  assert.deepEqual(echoed.roles.worker.candidates, ["openai-fallback"]);
  assert.equal(echoed.security.redactSecrets, false);
  assert.deepEqual(saveConfig(dir, echoed), echoed);
  const disk = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
  assert.deepEqual(disk, { ...config, roles: { ...config.roles, reviewer } });
  assert.deepEqual(readdirSync(dir), ["config.json"]);
});

test("invalid configuration, privileged fields, bad chains and secret values cannot be saved", t => {
  const dir = fixture(t);
  const file = join(dir, "config.json");
  writeFileSync(file, "{");
  assert.deepEqual(loadConfig(dir), DEFAULT_CONFIG);
  assert.throws(() => saveConfig(dir, DEFAULT_CONFIG));
  writeFileSync(file, '{"version":10}');
  assert.throws(() => saveConfig(dir, DEFAULT_CONFIG));
  assert.equal(readFileSync(file, "utf8"), '{"version":10}');
  writeFileSync(file, JSON.stringify(DEFAULT_CONFIG));
  process.env.DASHSCOPE_API_KEY = "fakeSecret123";
  const { members } = DEFAULT_CONFIG;
  const invalid = [
    { version: 10 }, { apiKey: "abc" }, { security: { redactSecrets: "false" } },
    { codexPath: "evil" }, { providers: [] }, { roles: { worker: { candidates: ["nonexistent"] } } },
    { members: [...members, members[0]] },
    { members: Array.from({ length: 21 }, (_, i) => ({ ...members[0], id: String(i) })) },
    ...[{ providerId: "unknown" }, { name: "fakeSecret123" }, { model: "sk-proj-abc123" }, { id: "../" },
      { id: "x".repeat(49) }, { baseUrl: "https://example.org" }, { credentialEnv: "HOME" }, { timeoutSec: -1 }]
      .map(fields => ({ members: [{ ...members[0], ...fields }, ...members.slice(1)] })),
  ];
  for (const patch of invalid) assert.throws(() => saveConfig(dir, patch));
  assert.equal(readFileSync(file, "utf8"), JSON.stringify(DEFAULT_CONFIG));
});

test("v1 migration is in memory until a successful revision-checked write, preserving original bytes and local paths", t => {
  const dir = fixture(t);
  const original: LegacyPluginConfigV1 = {
    version: 1, security: { redactSecrets: false }, ui: { locale: "en" },
    gpt: {
      enabled: true, provider: "codex", model: "my-gpt", effort: "medium", deepReviewEffort: "persistent",
      maxReviewRounds: 4, timeoutSec: 180, codexPath: "/local/codex", openaiBaseUrl: "https://api.openai.com/v1",
    },
    deepseek: {
      enabled: false, provider: "deepseek-api", model: "my-cli", apiModel: "my-api", timeoutSec: 9,
      claudePath: "/local/claude", apiBaseUrl: "https://api.deepseek.com",
    },
  };
  const raw = "\uFEFF" + JSON.stringify(original, null, 4) + "\r\n";
  writeFileSync(join(dir, "config.json"), raw);
  const { migratedFromV1, diskConfig, configRevision } = loadConfigBundle(dir);
  assert.ok(migratedFromV1);
  assert.equal(diskConfig.version, 2);
  assert.equal(diskConfig.members[0].model, "my-gpt");
  assert.equal(diskConfig.members[0].effort, "medium");
  assert.equal(diskConfig.members[0].timeoutSec, 180);
  assert.equal(diskConfig.members[2].model, "my-cli");
  assert.equal(diskConfig.members[2].apiModel, "my-api");
  assert.equal(diskConfig.members[3].model, "my-api");
  assert.equal(diskConfig.members[3].timeoutSec, 9);
  assert.equal(diskConfig.members[3].enabled, false);
  assert.deepEqual(diskConfig.roles.advisor.candidates, ["deepseek-api"]);
  assert.deepEqual(diskConfig.roles.reviewer, { candidates: ["codex-main"], deepReviewEffort: "persistent", maxReviewRounds: 4 });
  assert.throws(() => applyTeamPreset(dir, "local-free", "invalid"));
  assert.deepEqual(readdirSync(dir), ["config.json"]);
  assert.equal(readFileSync(join(dir, "config.json"), "utf8"), raw);
  process.env.M3T_CODEX_PATH = "override";
  saveConfig(dir, diskConfig, { expectedRevision: configRevision });
  assert.equal(localPaths(dir).codexPath, "override");
  delete process.env.M3T_CODEX_PATH;
  assert.deepEqual(localPaths(dir), { codexPath: "/local/codex", claudePath: "/local/claude" });
  const bundle = loadConfigBundle(dir);
  assert.equal(bundle.migratedFromV1, false);
  assert.deepEqual(bundle.diskConfig, diskConfig);
  const preset = applyTeamPreset(dir, "local-free", bundle.configRevision);
  assert.equal(preset.security.redactSecrets, false);
  assert.equal(preset.ui.locale, "en");
  assert.equal(localPaths(dir).codexPath, "/local/codex");
  assert.throws(() => saveConfig(dir, diskConfig, { expectedRevision: bundle.configRevision }), /刷新/);
  const backups = readdirSync(dir).filter(name => /^config\.v1\.backup\.\d+\.json$/.test(name));
  assert.equal(backups.length, 1);
  assert.equal(readFileSync(join(dir, backups[0]), "utf8"), raw);
});
