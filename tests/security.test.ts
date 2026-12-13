import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { realpathSync, writeFileSync } from "node:fs";
import { assertSafeDir, redactSecrets } from "../src/core/security.js";
import { fixture } from "./helpers.js";

test("masks keys, authorization headers, env assignments and private keys", () => {
  const cases = [
    "sk-token_123", "sk-proj-abc_def012", "sk-ant-secret", "Bearer token.123+/=",
    "DEEPSEEK_API_KEY=abc123", "OPENAI_API_KEY = 'two words'", '"ANTHROPIC_AUTH_TOKEN":"private"',
    "-----BEGIN RSA PRIVATE KEY-----\nabc\ndef\n-----END RSA PRIVATE KEY-----",
    "-----BEGIN OPENSSH PRIVATE KEY-----\nabc\n-----END OPENSSH PRIVATE KEY-----",
  ];
  for (const value of cases) {
    const masked = redactSecrets("before " + value + " after");
    assert.match(masked, /^before (?:[^=\n]*?[=:]\s*)?\[REDACTED\] after$/);
    assert.equal(redactSecrets(masked), masked);
  }
  assert.equal(redactSecrets("public code"), "public code");
  assert.equal(redactSecrets("-----BEGIN PRIVATE KEY-----\nunfinished"), "[REDACTED]");
});

test("directory validation resolves real directories and rejects files or missing paths", t => {
  const dir = fixture(t);
  const file = join(dir, "file.txt");
  writeFileSync(file, "hello");
  assert.equal(assertSafeDir(join(dir, ".")), realpathSync(dir));
  for (const path of ["", " ", file, join(dir, "missing")]) assert.throws(() => assertSafeDir(path));
});
