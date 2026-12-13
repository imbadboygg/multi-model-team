import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DEFAULT_CONFIG } from "../src/shared/types.js";
import { claudeUsesDeepSeek, findClaudeExecutable, findCodexExecutable, probeEnvironment, readCodexCachedModels } from "../src/core/envprobe.js";
import { fixture } from "./helpers.js";

test("custom binaries override environment, desktop builds and PATH", t => {
  const dir = fixture(t);
  const binary = (folder: string, name: string) => {
    mkdirSync(folder, { recursive: true });
    const file = join(folder, name);
    writeFileSync(file, "mock", { mode: 0o700 });
    return file;
  };
  const path = join(dir, "bin");
  process.env.PATH = path;
  const claude = binary(path, process.platform === "win32" ? "claude.cmd" : "claude");
  assert.equal(findClaudeExecutable(), claude);
  const custom = binary(dir, "custom");
  assert.equal(findClaudeExecutable(custom), custom);
  if (process.platform === "win32") {
    const root = join(dir, "OpenAI", "Codex", "bin");
    const older = binary(join(root, "a"), "codex.exe");
    const newer = binary(join(root, "b"), "codex.exe");
    utimesSync(older, 1000, 1000);
    assert.equal(findCodexExecutable(), newer);
  }
  process.env.CODEX_BIN = binary(dir, "env");
  assert.equal(findCodexExecutable(), process.env.CODEX_BIN);
  assert.equal(findCodexExecutable(custom), custom);
});

test("Claude routing requires a DeepSeek URL and credentials, cache respects model visibility", t => {
  const dir = fixture(t);
  const settings = join(dir, ".claude", "settings.json");
  const cache = join(dir, ".codex", "models_cache.json");
  mkdirSync(join(dir, ".claude"));
  mkdirSync(join(dir, ".codex"));
  writeFileSync(cache, "{");
  assert.deepEqual(readCodexCachedModels(), []);
  writeFileSync(cache, JSON.stringify({ models: [
    { slug: "visible", visibility: "list" }, { slug: "hidden", visibility: "hide" },
    { slug: "visible", visibility: "list" }, null, { slug: 4, visibility: "list" },
  ] }));
  assert.deepEqual(readCodexCachedModels(), ["visible"]);
  const env = { ANTHROPIC_BASE_URL: "https://api.deepseek.com/anthropic" };
  writeFileSync(settings, JSON.stringify({ env }));
  assert.equal(claudeUsesDeepSeek(), false);
  writeFileSync(settings, JSON.stringify({ env: { ...env, ANTHROPIC_AUTH_TOKEN: "testCredential" } }));
  assert.equal(claudeUsesDeepSeek(), true);
  const config = structuredClone(DEFAULT_CONFIG);
  process.env.M3T_CLAUDE_PATH = process.execPath;
  const probe = probeEnvironment(config, dir);
  assert.equal(probe.roles.advisor.activeProviderId, "claude-code");
  assert.doesNotMatch(JSON.stringify(probe), /testCredential/);
  writeFileSync(settings, "invalid");
  assert.equal(probeEnvironment(config, dir).roles.advisor.activeProviderId, "clipboard");
  process.env.DEEPSEEK_API_KEY = "fakeCredential";
  assert.equal(probeEnvironment(config, dir).roles.advisor.activeProviderId, "deepseek");
});
