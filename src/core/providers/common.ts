import { randomUUID } from "node:crypto";
import type { EffortLevel, PluginConfig, RunRecord } from "../../shared/types.js";
import { appendRun } from "../store.js";
import { redactSecrets } from "../security.js";

export type Outcome = Pick<RunRecord, "provider" | "model" | "status" | "exitCode" | "sessionId" | "verdict"> & { output: string };

export function failure(provider: string, model: string, message: string, timedOut = false): Outcome {
  return {
    provider, model, output: message, status: timedOut ? "timeout" : "error", exitCode: timedOut ? 124 : 1,
  };
}

export function mapOpenAiReasoningEffort(effort?: EffortLevel): "low" | "medium" | "high" | undefined {
  if (!effort) return undefined;
  if (effort === "low" || effort === "medium") return effort;
  return "high";
}

export function finishRun(
  options: { config: PluginConfig; dataDir: string },
  started: number,
  meta: Pick<RunRecord, "kind" | "roleLabel" | "workdir" | "effort" | "deep" | "round"
    | "roleId" | "memberId" | "adapter" | "capabilityMode" | "fallbackAttempts">,
  result: Outcome,
) {
  const { output, ...fields } = result;
  const redact = options.config.security.redactSecrets;
  const text = redact ? redactSecrets(output) : output;
  const record = appendRun(options.dataDir, {
    id: randomUUID(), ts: new Date(started).toISOString(), durationMs: Date.now() - started,
    ...meta, ...fields, summary: text.trim().replace(/\s+/g, " ").slice(0, 240),
  }, text, redact);
  return { record, output: text };
}
