import type { EffortLevel, ProviderSpec } from "../../shared/types.js";
import { credentialValue, redactSecrets, SENSITIVE_ENV_VARS } from "../security.js";
import { resolveSecret } from "../secrets.js";
import { BUILTIN_PROVIDERS, validEndpoint } from "./catalog.js";
import { failure, mapOpenAiReasoningEffort, type Outcome } from "./common.js";

const RESERVED_RELAY_ENVS = new Set([
  ...SENSITIVE_ENV_VARS.map(v => v.toUpperCase()),
  ...BUILTIN_PROVIDERS.map(p => p.credentialEnv?.toUpperCase()).filter((v): v is string => !!v),
]);

interface ChatOptions {
  dataDir?: string;
  provider: ProviderSpec;
  model: string;
  system: string;
  task: string;
  timeoutSec: number;
  effort?: EffortLevel;
  signal?: AbortSignal;
}

function textContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content.flatMap(block => {
    if (typeof block === "string") return [block];
    if (block && (block.type === "text" || block.type === undefined) && typeof block.text === "string") {
      return [block.text];
    }
    return [];
  }).join("\n");
}

export async function readLimitedJson(response: Response, limit: number, signal?: AbortSignal): Promise<unknown> {
  const reader = response.body?.getReader();
  if (!reader) throw new Error("Missing response body");
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    signal?.throwIfAborted();
    if (Number(response.headers.get("content-length")) > limit) throw new Error("Response too large");
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    while (true) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > limit) throw new Error("Response too large");
      chunks.push(value);
    }
    return JSON.parse(Buffer.concat(chunks, bytes).toString("utf8").replace(/^\uFEFF/, ""));
  } finally {
    signal?.removeEventListener("abort", cancel);
    cancel();
    reader.releaseLock();
  }
}

export async function chat(opts: ChatOptions): Promise<Outcome> {
  const { provider: p, model, timeoutSec, system, task, signal } = opts;
  const fail = (message: string, timeout = false) => failure(p.id, model, message, timeout);
  if (signal?.aborted) return fail("API 请求已取消", true);
  if (!p.baseUrl || !["openai-chat", "anthropic-messages"].includes(p.adapter)) return fail("无效的 API 配置");
  if (p.source === "local" && p.credentialEnv && RESERVED_RELAY_ENVS.has(p.credentialEnv.trim().toUpperCase())) {
    return fail("自定义中转禁止读取内置厂商或 CLI 专属凭据");
  }
  const key = p.credentialEnv ? (opts.dataDir ? resolveSecret(opts.dataDir, p.credentialEnv) : credentialValue(p.credentialEnv)) : undefined;
  if (!key && p.apiKeyRequired !== false) return fail("请设置 " + p.credentialEnv);
  const anthropic = p.adapter === "anthropic-messages";
  const url = p.baseUrl.replace(/\/+$/, "") + (anthropic ? "/v1/messages" : "/chat/completions");
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  const user = { role: "user", content: task };
  const payload: Record<string, unknown> = { model };
  if (anthropic) {
    if (key) headers["x-api-key"] = key;
    headers["anthropic-version"] = "2023-06-01";
    Object.assign(payload, { system, max_tokens: 4096, messages: [user] });
  } else {
    if (key) headers.Authorization = "Bearer " + key;
    payload.messages = [{ role: "system", content: system }, user];
    if (p.supportsEffort && opts.effort) payload.reasoning_effort = mapOpenAiReasoningEffort(opts.effort);
  }
  const timeout = timeoutSec > 0 ? AbortSignal.timeout(Math.ceil(timeoutSec * 1000)) : undefined;
  const combined = signal && timeout ? AbortSignal.any([signal, timeout]) : signal ?? timeout;
  try {
    if (!validEndpoint(p.baseUrl)) return fail("无效的 API 地址");
    const response = await fetch(url, {
      method: "POST", signal: combined, redirect: "error", headers, body: JSON.stringify(payload),
    });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      return fail("API 请求失败，HTTP " + response.status);
    }
    const json = await readLimitedJson(response, 8 * 1024 * 1024, combined) as {
      choices?: { message?: { content?: unknown } }[]; content?: unknown;
    };
    combined?.throwIfAborted();
    const content = textContent(anthropic ? json?.content : json?.choices?.[0]?.message?.content);
    if (!content.trim()) return fail("API 没有返回有效内容");
    const output = redactSecrets(content, p.credentialEnv ? [p.credentialEnv] : []);
    return { provider: p.id, model, status: "ok", exitCode: 0, output };
  } catch {
    if (signal?.aborted) return fail("API 请求已取消", true);
    return timeout?.aborted ? fail("API 请求超时", true) : fail("API 连接失败或响应格式错误，请检查服务地址和网络");
  }
}
