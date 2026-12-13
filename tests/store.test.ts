import assert from "node:assert/strict";
import { test } from "node:test";
import { join } from "node:path";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { appendRun, clearHistory, getRunDetail, listRuns } from "../src/core/store.js";
import type { RunRecord } from "../src/shared/types.js";
import { fixture } from "./helpers.js";

const record: RunRecord = {
  id: "one", ts: "2026-05-04T12:00:00Z", kind: "gpt_worker", roleLabel: "GPT", model: "test",
  provider: "codex", exitCode: 0, status: "ok", durationMs: 42, summary: "Bearer private_value",
};

test("history is sorted by time, tolerates damaged JSONL, and clears only recorded files", t => {
  const dir = fixture(t);
  assert.deepEqual(listRuns(dir), []);
  const saved = appendRun(dir, record, "OPENAI_API_KEY=verysecret\nreply", true);
  const history = join(dir, "history.jsonl");
  assert.doesNotMatch(readFileSync(history, "utf8"), /private_value/);
  assert.equal(getRunDetail(dir, "one")?.fullOutput, "OPENAI_API_KEY=[REDACTED]\nreply");
  appendFileSync(history, "{incomplete\nnull\n");
  appendRun(dir, { ...record, id: "two", ts: "2025-01-01T00:00:00.000Z" }, "sk-private", false);
  assert.deepEqual(listRuns(dir, 1), [saved]);
  assert.equal(listRuns(dir, 0).length, 0);
  assert.equal(getRunDetail(dir, "two")?.fullOutput, "sk-private");
  assert.equal(getRunDetail(dir, "two")?.summary, record.summary);
  const unrelated = join(dir, "outputs", "keep.txt");
  writeFileSync(unrelated, "unrelated");
  clearHistory(dir);
  clearHistory(dir);
  assert.equal(existsSync(saved.outputFile!), false);
  assert.equal(existsSync(unrelated), true);
  assert.deepEqual(listRuns(dir), []);
  assert.equal(getRunDetail(dir, "two"), null);
});

test("record IDs cannot traverse directories or overwrite existing runs", t => {
  const dir = fixture(t);
  for (const id of ["../outside", "..\\escape", "file:stream", ""]) {
    assert.throws(() => appendRun(dir, { ...record, id }, "test", true));
    assert.equal(getRunDetail(dir, id), null);
  }
  appendRun(dir, record, "original", true);
  assert.throws(() => appendRun(dir, record, "replacement", true));
  assert.equal(getRunDetail(dir, record.id)?.fullOutput, "original");
});
