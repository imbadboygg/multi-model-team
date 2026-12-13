import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCodexArgs, extractCodexSessionId, parseReviewVerdict } from "../src/core/providers/gpt.js";
import { DEFAULT_CONFIG } from "../src/shared/types.js";

test("session ID comes from the event stream, ignoring unrelated output", () => {
  assert.equal(extractCodexSessionId('invalid\n{"type":"thread.started","thread_id":"abc-123"}\n{}'), "abc-123");
  assert.equal(extractCodexSessionId('{"session_id":"sess_23"}'), "sess_23");
  assert.equal(extractCodexSessionId('{"type":"session_meta","payload":{"id":"thread-1"}}'), "thread-1");
  assert.equal(extractCodexSessionId("SESSION_ID=xyz"), "xyz");
  assert.equal(extractCodexSessionId('{"type":"item.completed","item":{"id":"msg1"}}'), null);
  assert.equal(extractCodexSessionId(""), null);
});

test("review verdict strictly parses only the final non-empty verdict line", () => {
  assert.equal(parseReviewVerdict("no issues\nVERDICT: PASS"), "PASS");
  assert.equal(parseReviewVerdict("**verdict： BLOCK**\r\n"), "BLOCK");
  assert.equal(parseReviewVerdict("正文提到示例 VERDICT: BLOCK\nVERDICT: PASS"), "PASS");
  assert.equal(parseReviewVerdict("VERDICT: PASS\n但审查其实中断未完成"), undefined);
  for (const text of ["PASS", "VERDICT: PASSING", "use VERDICT: PASS", "VERDICT: PASS / BLOCK"]) {
    assert.equal(parseReviewVerdict(text), undefined);
  }
});

test("worker, resume, worktree, review and health always set the sandbox on exec", () => {
  const defaults = { model: "test-model", effort: "xhigh" as const };
  const review = { config: DEFAULT_CONFIG, dataDir: ".", repoDir: ".", base: "main" };
  for (const [opts, sandbox] of [
    [{}, "workspace-write"], [{ readonly: true }, "read-only"], [{ resumeSessionId: "thread-1" }, "workspace-write"],
    [{ worktree: true }, "workspace-write"], [{ review }, "read-only"], [{ health: true }, "read-only"],
  ] as const) {
    const args = buildCodexArgs({ ...defaults, ...opts }, "receipt.txt");
    assert.deepEqual(args.slice(0, 3), ["exec", "-s", sandbox]);
    assert.ok(!args.includes("--dangerously-bypass-approvals-and-sandbox"));
    assert.ok(!args.includes("danger-full-access"));
    assert.ok(args.includes('approval_policy="never"'));
    assert.deepEqual(args.slice(-4), ["--json", "-o", "receipt.txt", "-"]);
    if ("review" in opts) assert.deepEqual(args.slice(3, 6), ["review", "--base", "main"]);
    if ("resumeSessionId" in opts) assert.deepEqual(args.slice(3, 5), ["resume", "thread-1"]);
    if ("worktree" in opts) assert.ok(args.includes("--worktree"));
  }
  assert.throws(() => buildCodexArgs({ ...defaults, model: "--dangerously-bypass-approvals-and-sandbox" }));
  assert.throws(() => buildCodexArgs({ ...defaults, resumeSessionId: "--last" }));
  assert.throws(() => buildCodexArgs({ ...defaults, review: { ...review, commit: "abc123" } }));
});
