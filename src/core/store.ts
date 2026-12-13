import { appendFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { RunDetail, RunKind, RunRecord, RunStatus } from "../shared/types.js";
import { withFileLock } from "./lock.js";
import { redactSecrets } from "./security.js";

const validId = (id: unknown): id is string => typeof id === "string" && /^[\w-]{1,128}$/.test(id);
const VALID_KINDS = new Set<RunKind>(["deepseek_ask", "gpt_worker", "gpt_review", "advisor", "worker", "reviewer"]);
const VALID_STATUSES = new Set<RunStatus>(["ok", "blocked", "error", "timeout", "clipboard", "suggest"]);
const history = (dir: string) => join(dir, "history.jsonl");
const output = (dir: string, id: string) => join(dir, "outputs", id + ".txt");

function checkPath(path: string) {
  if (lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink()) {
    throw new Error("历史记录路径不允许使用符号链接");
  }
}

function sanitizeRecord(item: unknown): RunRecord | null {
  if (!item || typeof item !== "object") return null;
  const r = item as Record<string, unknown>;
  if (!validId(r.id) || typeof r.ts !== "string" || !Number.isFinite(Date.parse(r.ts))) return null;
  if (typeof r.summary !== "string") return null;
  const kind: RunKind = VALID_KINDS.has(r.kind as RunKind) ? (r.kind as RunKind) : "gpt_worker";
  const status: RunStatus = VALID_STATUSES.has(r.status as RunStatus) ? (r.status as RunStatus) : "error";
  const record: RunRecord = {
    id: r.id,
    ts: r.ts,
    kind,
    roleLabel: typeof r.roleLabel === "string" ? r.roleLabel : kind,
    provider: typeof r.provider === "string" ? r.provider : "unknown",
    model: typeof r.model === "string" ? r.model : "unknown",
    status,
    exitCode: typeof r.exitCode === "number" && Number.isFinite(r.exitCode) ? r.exitCode : 0,
    durationMs: typeof r.durationMs === "number" && Number.isFinite(r.durationMs) ? r.durationMs : 0,
    summary: r.summary,
  };
  if (r.roleId === "advisor" || r.roleId === "worker" || r.roleId === "reviewer") record.roleId = r.roleId;
  if (typeof r.memberId === "string") record.memberId = r.memberId;
  if (r.adapter === "codex-cli" || r.adapter === "claude-cli" || r.adapter === "gemini-cli" || r.adapter === "openai-chat" ||
      r.adapter === "anthropic-messages" || r.adapter === "clipboard") record.adapter = r.adapter;
  if (r.capabilityMode === "read-only" || r.capabilityMode === "workspace-write" ||
      r.capabilityMode === "suggest" || r.capabilityMode === "clipboard") record.capabilityMode = r.capabilityMode;
  if (Array.isArray(r.fallbackAttempts)) record.fallbackAttempts = r.fallbackAttempts.filter(v => typeof v === "string");
  if (typeof r.effort === "string") record.effort = r.effort;
  if (typeof r.workdir === "string") record.workdir = r.workdir;
  if (typeof r.sessionId === "string") record.sessionId = r.sessionId;
  if (r.verdict === "PASS" || r.verdict === "BLOCK") record.verdict = r.verdict;
  if (typeof r.round === "number" && Number.isInteger(r.round) && r.round > 0) record.round = r.round;
  if (typeof r.deep === "boolean") record.deep = r.deep;
  if (typeof r.outputFile === "string") record.outputFile = r.outputFile;
  return record;
}

function redactRecordFields(item: RunRecord): RunRecord {
  const copy = { ...item };
  for (const key of ["summary", "roleLabel", "provider", "model", "memberId", "effort", "sessionId", "workdir", "outputFile"] as const) {
    if (typeof item[key] === "string") copy[key] = redactSecrets(item[key]);
  }
  if (item.fallbackAttempts) copy.fallbackAttempts = item.fallbackAttempts.map(value => redactSecrets(value));
  return copy;
}

export function appendRun(dataDir: string, record: RunRecord, fullOutput: string, redact: boolean): RunRecord {
  if (!validId(record.id)) throw new Error("无效的记录 ID");
  return withFileLock(join(dataDir, "history.lock"), () => {
    const dir = join(dataDir, "outputs");
    checkPath(dir);
    checkPath(history(dataDir));
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const outputFile = output(dataDir, record.id);
    const baseSaved = sanitizeRecord({ ...record, outputFile });
    if (!baseSaved) throw new Error("无效的运行记录");
    const saved = redact ? redactRecordFields(baseSaved) : baseSaved;
    writeFileSync(outputFile, redact ? redactSecrets(fullOutput) : fullOutput, { flag: "wx", mode: 0o600 });
    try {
      appendFileSync(history(dataDir), JSON.stringify(saved) + "\n", { mode: 0o600 });
    } catch (error) {
      rmSync(outputFile, { force: true });
      throw error;
    }
    return saved;
  });
}

function readRecords(dir: string): RunRecord[] {
  const file = history(dir);
  checkPath(file);
  if (!existsSync(file)) return [];
  const records: RunRecord[] = [];
  for (const line of readFileSync(file, "utf8").split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed = sanitizeRecord(JSON.parse(line));
      if (parsed) records.push(parsed);
    } catch { /* A partial JSONL line must not hide other runs. */ }
  }
  return records;
}

export function listRuns(dataDir: string, limit = 50, redact = false): RunRecord[] {
  return readRecords(dataDir)
    .reverse()
    .sort((a, b) => Date.parse(b.ts) - Date.parse(a.ts))
    .slice(0, Math.max(0, limit))
    .map(item => (redact ? redactRecordFields(item) : item));
}

export function getRunDetail(dataDir: string, id: string, redact = false): RunDetail | null {
  if (!validId(id)) return null;
  const record = readRecords(dataDir).find(item => item.id === id);
  if (!record) return null;
  checkPath(join(dataDir, "outputs"));
  const file = output(dataDir, id);
  checkPath(file);
  const rawOutput = existsSync(file) ? readFileSync(file, "utf8") : "";
  const safeRecord = redact ? redactRecordFields(record) : record;
  return {
    ...safeRecord,
    fullOutput: redact ? redactSecrets(rawOutput) : rawOutput,
  };
}

export function clearHistory(dataDir: string): void {
  withFileLock(join(dataDir, "history.lock"), () => {
    checkPath(join(dataDir, "outputs"));
    // Only delete owned output names. Never follow paths supplied by a JSONL record.
    for (const { id } of readRecords(dataDir)) rmSync(output(dataDir, id), { force: true });
    rmSync(history(dataDir), { force: true });
  });
}
