import assert from "node:assert/strict";
import { closeSync, openSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { loadConfigBundle, loadDiskConfig, saveConfig } from "../src/core/config.js";
import { mapOpenAiReasoningEffort } from "../src/core/providers/common.js";
import { isModelUnsupportedError, resolveClipboardCommands } from "../src/core/providers/deepseek.js";
import { buildCodexArgs, parseReviewVerdict } from "../src/core/providers/gpt.js";
import { runSubprocess } from "../src/core/runner.js";
import { redactSecrets } from "../src/core/security.js";
import { appendRun, listRuns } from "../src/core/store.js";
import { fixture, supportRestrictedPipes } from "./helpers.js";
import { DEFAULT_CONFIG } from "../src/shared/types.js";

test("redacts AWS keys, Basic auth, URL credentials (incl. password-only), escaped quotes, and active env secrets", () => {
  const prevDs = process.env.DEEPSEEK_API_KEY;
  const prevCodex = process.env.CODEX_API_KEY;
  process.env.DEEPSEEK_API_KEY = "custom_live_secret_987654";
  process.env.CODEX_API_KEY = "codex_raw_token_556677";
  try {
    const sample = [
      "Authorization: Basic dXNlcjpwYXNz",
      "https://alice:topsecret@example.com/path",
      "redis://:demo_password@localhost:6379",
      "AWS_SECRET_ACCESS_KEY=wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY",
      "AKIAIOSFODNN7EXAMPLE",
      '{\\"password\\":\\"my\\\\"escaped\\" pass_tail\\"}',
      "leaked raw values: custom_live_secret_987654 and codex_raw_token_556677",
    ].join("\n");
    const out = redactSecrets(sample);
    assert.ok(!out.includes("dXNlcjpwYXNz"));
    assert.ok(!out.includes("alice:topsecret"));
    assert.ok(!out.includes("demo_password"));
    assert.ok(!out.includes("wJalrXUtnFEMI"));
    assert.ok(!out.includes("AKIAIOSFODNN7EXAMPLE"));
    assert.ok(!out.includes("escaped"));
    assert.ok(!out.includes("pass_tail"));
    assert.ok(!out.includes("custom_live_secret_987654"));
    assert.ok(!out.includes("codex_raw_token_556677"));
  } finally {
    if (prevDs === undefined) delete process.env.DEEPSEEK_API_KEY;
    else process.env.DEEPSEEK_API_KEY = prevDs;
    if (prevCodex === undefined) delete process.env.CODEX_API_KEY;
    else process.env.CODEX_API_KEY = prevCodex;
  }
});

test("saveConfig blocks privileged fields when allowPrivileged=false and enforces optimistic revision lock", () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-cfg-"));
  try {
    const initial = loadConfigBundle(dir);
    assert.throws(() => saveConfig(
      dir,
      {
        gpt: {
          model: "gpt-6.3-astra",
          codexPath: "/evil/bin",
          openaiBaseUrl: "https://evil.example/v1",
        },
        deepseek: {
          claudePath: "/evil/claude",
          apiBaseUrl: "https://evil.example",
        },
      },
      { allowPrivileged: false, expectedRevision: initial.configRevision },
    ), /特权/);
    assert.deepEqual(loadDiskConfig(dir), DEFAULT_CONFIG);

    // 携带过期 revision 保存必须抛错防覆盖
    assert.throws(
      () => saveConfig(dir, { ui: { locale: "en" } }, { allowPrivileged: false, expectedRevision: "stale-rev" }),
      /刷新后再保存/,
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("listRuns re-redacts historical summaries written while redaction was temporarily off", () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-hist-"));
  try {
    appendRun(
      dir,
      {
        id: "unredacted-1",
        ts: new Date().toISOString(),
        kind: "gpt_worker",
        roleLabel: "GPT 执行",
        provider: "codex",
        model: "gpt-6.3-astra",
        status: "ok",
        exitCode: 0,
        durationMs: 10,
        summary: "token=sk-proj-secret1234567890",
      },
      "Bearer abcdef1234567890",
      false,
    );
    const masked = listRuns(dir, 10, true);
    assert.equal(masked.length, 1);
    assert.ok(!masked[0].summary.includes("sk-proj-secret1234567890"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("parseReviewVerdict strictly parses only the final non-empty line", () => {
  assert.equal(parseReviewVerdict("正文提到示例 VERDICT: PASS 但审查意外中断，没有结论。"), undefined);
  assert.equal(parseReviewVerdict("正文说明示例 VERDICT: BLOCK 不算数。\n\n`VERDICT: PASS`"), "PASS");
  assert.equal(parseReviewVerdict("存在严重漏洞。\n**VERDICT: BLOCK**"), "BLOCK");
  assert.equal(parseReviewVerdict("> VERDICT: PASS"), undefined);
  assert.equal(parseReviewVerdict("VERDICT: PA**SS"), undefined);
  assert.equal(parseReviewVerdict(""), undefined);
});

test("corrupted config.json refuses overwrite, model fallback classifier is precise, and secret sessionId is rejected", () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-corrupt-"));
  try {
    writeFileSync(join(dir, "config.json"), "{ invalid json", "utf8");
    assert.throws(() => saveConfig(dir, { ui: { locale: "en" } }), /语法错误/);
    assert.equal(readFileSync(join(dir, "config.json"), "utf8"), "{ invalid json");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }

  assert.equal(isModelUnsupportedError("model_not_found"), true);
  assert.equal(isModelUnsupportedError("Model Not Exist"), true);
  assert.equal(isModelUnsupportedError("Model deepseek-v4.1-flash does not exist"), true);
  assert.equal(isModelUnsupportedError("Model deepseek-v4.1-flash is unsupported"), true);
  assert.equal(isModelUnsupportedError("invalid_request_error: prompt is too long"), false);

  assert.throws(
    () => buildCodexArgs({ model: "gpt-6.3-astra", effort: "xhigh", resumeSessionId: "sk-proj-secret12345" }),
    /无效的会话 ID/,
  );
});

test("rejects resumeSessionId combined with worktree and clamps OpenAI API reasoning effort", () => {
  assert.throws(
    () =>
      buildCodexArgs({
        model: "gpt-6.3-astra",
        effort: "xhigh",
        resumeSessionId: "sess-123",
        worktree: true,
      }),
    /不能同时指定/,
  );
  assert.equal(mapOpenAiReasoningEffort("low"), "low");
  assert.equal(mapOpenAiReasoningEffort("medium"), "medium");
  assert.equal(mapOpenAiReasoningEffort("xhigh"), "high");
  assert.equal(mapOpenAiReasoningEffort("ultra"), "high");
  assert.equal(mapOpenAiReasoningEffort("persistent"), "high");
});

test("clipboard helper always uses absolute system binary paths", () => {
  const cmds = resolveClipboardCommands();
  for (const [bin] of cmds) {
    assert.ok(bin.includes("\\") || bin.startsWith("/"), `expected absolute path, got ${bin}`);
  }
});

test("runSubprocess propagates AbortSignal to terminate child immediately", async t => {
  supportRestrictedPipes(t, fixture(t));
  const ac = new AbortController();
  const promise = runSubprocess({
    command: process.execPath,
    args: ["-e", "setTimeout(() => {}, 30000)"],
    signal: ac.signal,
  });
  setTimeout(() => ac.abort(), 80);
  const res = await promise;
  assert.equal(res.aborted, true);
  assert.ok(res.durationMs < 5000);
});

test("installer refuses to overwrite an unrelated non-empty directory", () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-inst-"));
  try {
    writeFileSync(join(dir, "README.md"), "user important file", "utf8");
    const file = join(dir, "installer-stderr.txt");
    const fd = openSync(file, "wx");
    try {
      const res = spawnSync(process.execPath, ["scripts/install.mjs", "--target", dir], {
        stdio: ["ignore", "ignore", fd],
      });
      assert.ifError(res.error);
      assert.equal(res.status, 1);
    } finally {
      closeSync(fd);
    }
    assert.match(readFileSync(file, "utf8"), /非空且不含 plugin\.json/);
    assert.equal(readFileSync(join(dir, "README.md"), "utf8"), "user important file");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
