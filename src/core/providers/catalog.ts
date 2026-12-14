import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { DEFAULT_CONFIG, type PluginConfig, type ProviderSpec, type TeamPresetId, type TeamPresetInfo } from "../../shared/types.js";
import { withFileLock } from "../lock.js";
import { checkedPath, writePrivateAtomic } from "../private-files.js";
import { safeSetting, SECRET_NAME } from "../security.js";

const geminiKeys = "https://aistudio.google.com/apikey";
const zhipuKeys = "https://bigmodel.cn/usercenter/proj-mgmt/apikeys";
const arkKeys = "https://console.volcengine.com/ark/region:ark+cn-beijing/apiKey";

function api(
  id: string, label: string, labelEn: string, category: "cloud-cn" | "cloud-global" | "local" | "subscription",
  baseUrl: string, credentialEnv: string | undefined, defaultModel: string, modelSuggestions: string[],
  keyConsoleUrl?: `https://${string}`,
): ProviderSpec {
  return {
    id, label, labelEn, category, source: "builtin", adapter: "openai-chat",
    billingKind: category === "subscription" ? "subscription" : category === "local" ? "free" : "api",
    baseUrl, ...(credentialEnv ? { credentialEnv } : { apiKeyRequired: false }),
    ...(keyConsoleUrl && { keyConsoleUrl }),
    defaultModel, modelSuggestions, capabilities: ["chat", "review"],
  };
}

export const BUILTIN_PROVIDERS: ProviderSpec[] = [
  {
    id: "codex-cli", label: "Codex CLI", labelEn: "Codex CLI", category: "cli", source: "builtin",
    billingKind: "subscription", loginCommand: "codex login", badge: "ChatGPT 订阅",
    adapter: "codex-cli", supportsEffort: true, capabilities: ["chat", "read-dir", "write-sandbox", "review"],
    defaultModel: "gpt-6.3-astra", modelSuggestions: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra"],
  },
  {
    id: "claude-code", label: "Claude Code", labelEn: "Claude Code", category: "cli", source: "builtin",
    billingKind: "subscription", loginCommand: "claude auth login", badge: "Claude 订阅",
    adapter: "claude-cli", capabilities: ["chat", "read-dir"], defaultModel: "claude-sonnet-4-5",
    modelSuggestions: ["claude-sonnet-4-5", "claude-opus-4-1", "deepseek-v4.1-flash"],
  },
  {
    id: "gemini-cli", label: "Gemini CLI", labelEn: "Gemini CLI", category: "cli", source: "builtin",
    billingKind: "subscription", loginCommand: "gemini", adapter: "gemini-cli", capabilities: ["chat", "read-dir"],
    keyConsoleUrl: geminiKeys,
    defaultModel: "gemini-2.5-pro", modelSuggestions: ["gemini-2.5-pro", "gemini-2.5-flash"],
  },
  {
    ...api("zhipu-coding", "智谱 GLM Coding Plan", "Zhipu GLM Coding Plan", "subscription",
      "https://open.bigmodel.cn/api/coding/paas/v4", "ZHIPU_CODING_API_KEY", "glm-4.7", ["glm-4.7", "glm-4.6", "glm-4.5"], zhipuKeys),
    docsUrl: "https://docs.bigmodel.cn/cn/coding-plan/overview",
  },
  {
    ...api("bailian-coding", "阿里云百炼 Coding Plan", "Alibaba Bailian Coding Plan", "subscription",
      "https://coding.dashscope.aliyuncs.com/v1", "DASHSCOPE_CODING_API_KEY", "qwen3-coder-plus",
      ["qwen3-coder-plus", "qwen3.5-plus", "kimi-k2.5", "glm-4.7"], "https://bailian.console.aliyun.com/?tab=coding-plan"),
    docsUrl: "https://help.aliyun.com/zh/model-studio/coding-plan",
  },
  {
    ...api("volcengine-coding", "火山方舟 Coding Plan", "Volcengine Ark Coding Plan", "subscription",
      "https://ark.cn-beijing.volces.com/api/coding/v3", "ARK_CODING_API_KEY", "doubao-seed-code-preview",
      ["doubao-seed-code-preview", "deepseek-v3.2", "kimi-k2.5"], arkKeys),
    docsUrl: "https://www.volcengine.com/docs/82379",
  },
  {
    ...api("kimi-coding", "Kimi Code 会员订阅", "Kimi Code Plan", "subscription",
      "https://api.kimi.com/coding/v1", "MOONSHOT_CODING_API_KEY", "kimi-for-coding", ["kimi-for-coding", "kimi-k2.5"],
      "https://www.kimi.com/code"),
    docsUrl: "https://www.kimi.com/coding",
  },
  api("deepseek", "深度求索", "DeepSeek", "cloud-cn", "https://api.deepseek.com", "DEEPSEEK_API_KEY",
    "deepseek-flash", ["deepseek-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner"],
    "https://platform.deepseek.com/api_keys"),
  api("qwen", "通义千问", "Qwen", "cloud-cn", "https://dashscope.aliyuncs.com/compatible-mode/v1", "DASHSCOPE_API_KEY",
    "qwen-plus", ["qwen-max", "qwen-plus", "qwen3-coder-plus"], "https://bailian.console.aliyun.com/?tab=model#/api-key"),
  api("kimi", "月之暗面", "Kimi", "cloud-cn", "https://api.moonshot.cn/v1", "MOONSHOT_API_KEY",
    "kimi-k2-0905-preview", ["kimi-k2-0905-preview", "moonshot-v1-128k"], "https://platform.moonshot.cn/console/api-keys"),
  api("zhipu", "智谱", "Zhipu", "cloud-cn", "https://open.bigmodel.cn/api/paas/v4", "ZHIPUAI_API_KEY",
    "glm-4.5", ["glm-4.5", "glm-4.5-air"], zhipuKeys),
  api("doubao", "豆包", "Doubao", "cloud-cn", "https://ark.cn-beijing.volces.com/api/v3", "ARK_API_KEY",
    "doubao-seed-1-6-250615", ["doubao-seed-1-6-250615", "doubao-1-5-pro-32k-250115"], arkKeys),
  api("siliconflow", "硅基流动", "SiliconFlow", "cloud-cn", "https://api.siliconflow.cn/v1", "SILICONFLOW_API_KEY",
    "deepseek-ai/DeepSeek-V3", ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen3-Coder-480B-A35B-Instruct"],
    "https://cloud.siliconflow.cn/account/ak"),
  { ...api("openai", "OpenAI", "OpenAI", "cloud-global", "https://api.openai.com/v1", "OPENAI_API_KEY",
    "gpt-4.1", ["gpt-4.1", "o3", "o4-mini"], "https://platform.openai.com/api-keys"), supportsEffort: true },
  { ...api("anthropic", "Anthropic", "Anthropic", "cloud-global", "https://api.anthropic.com", "ANTHROPIC_API_KEY",
    "claude-sonnet-4-5", ["claude-sonnet-4-5", "claude-opus-4-1"], "https://console.anthropic.com/settings/keys"),
    adapter: "anthropic-messages" },
  api("openrouter", "OpenRouter", "OpenRouter", "cloud-global", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY",
    "anthropic/claude-sonnet-4.5", ["anthropic/claude-sonnet-4.5", "openai/gpt-4.1", "deepseek/deepseek-r1"],
    "https://openrouter.ai/keys"),
  api("gemini-api", "Gemini API", "Gemini API", "cloud-global", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY",
    "gemini-2.5-pro", ["gemini-2.5-pro", "gemini-2.5-flash"], geminiKeys),
  api("ollama", "Ollama", "Ollama", "local", "http://127.0.0.1:11434/v1", undefined,
    "qwen2.5-coder:14b", ["qwen2.5-coder:14b", "deepseek-r1:14b", "llama3.3"]),
  api("lmstudio", "LM Studio", "LM Studio", "local", "http://127.0.0.1:1234/v1", undefined,
    "local-model", ["local-model"]),
  {
    id: "clipboard", label: "剪贴板接力", labelEn: "Clipboard", category: "manual", source: "builtin",
    adapter: "clipboard", defaultModel: "manual-web-ai", modelSuggestions: ["manual-web-ai"], capabilities: ["chat"],
  },
];

export function validEndpoint(value: string): boolean {
  try {
    // 先检查原始 authority，避免 URL 将 127.1、整数地址、空账号等归一化后放行。
    if (/[\s\\?#]/.test(value) || !/^https?:\/\/[^/@]+(?:\/|$)/i.test(value)) return false;
    const url = new URL(value);
    if (url.username || url.password || !safeSetting(decodeURIComponent(value))) return false;
    return url.protocol === "https:" || /^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:\/|$)/i.test(value);
  } catch { return false; }
}

export const modelSchema = z.string().trim().max(256).regex(/^[\w][\w.:/@+-]*$/).refine(value => safeSetting(value));
const label = z.string().trim().min(1).max(128).refine(value => safeSetting(value));
const localId = z.string().regex(/^[\w-]{1,48}$/).refine(value => safeSetting(value));
const localProvider = z.object({
  id: localId,
  label: label.optional(), labelEn: label.optional(),
  category: z.enum(["local", "cloud-cn", "cloud-global", "subscription"]).optional(),
  adapter: z.enum(["openai-chat", "anthropic-messages"]),
  baseUrl: z.string().max(2048).refine(validEndpoint),
  credentialEnv: z.string().max(128).regex(SECRET_NAME).optional(),
  apiKeyRequired: z.boolean().optional(),
  defaultModel: modelSchema, modelSuggestions: z.array(modelSchema).optional(),
  supportsEffort: z.boolean().optional(),
  source: z.literal("local").optional(),
  capabilities: z.array(z.enum(["chat", "review"])).optional(),
}).strict().refine(p => p.apiKeyRequired === false || !!p.credentialEnv);

export function loadProviderCatalog(dataDir: string): ProviderSpec[] {
  const providers = structuredClone(BUILTIN_PROVIDERS);
  checkedPath(join(dataDir, "providers.local.json"));
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(join(dataDir, "providers.local.json"), "utf8").replace(/^\uFEFF/, ""));
  } catch (err) {
    if (err instanceof SyntaxError || (err as NodeJS.ErrnoException).code === "ENOENT") return providers;
    throw err;
  }
  const entries = Array.isArray(raw) ? raw : (raw as { providers?: unknown } | null)?.providers;
  if (!Array.isArray(entries)) return providers;
  const ids = new Set(providers.map(p => p.id));
  for (const entry of entries) {
    const parsed = localProvider.safeParse(entry);
    if (!parsed.success) continue;
    const p = parsed.data;
    if (ids.has(p.id.toLowerCase())) continue;
    ids.add(p.id.toLowerCase());
    providers.push({
      ...p, source: "local", category: p.category ?? "local",
      ...(p.category === "subscription" && { billingKind: "subscription" }),
      label: p.label ?? p.id, labelEn: p.labelEn ?? p.label ?? p.id,
      modelSuggestions: p.modelSuggestions ?? [p.defaultModel], capabilities: ["chat", "review"],
    });
  }
  return providers;
}

function editLocalProvider(dataDir: string, id: string, entry?: z.infer<typeof localProvider>) {
  const lower = localId.parse(id).toLowerCase();
  if (BUILTIN_PROVIDERS.some(p => p.id === lower)) throw new Error("Cannot modify a built-in provider");
  const file = join(dataDir, "providers.local.json");
  const lock = file + ".lock";
  checkedPath(dataDir, "directory");
  checkedPath(lock);
  return withFileLock(lock, () => {
    const original = checkedPath(file) ? readFileSync(file, "utf8") : undefined;
    const raw = original === undefined ? [] : JSON.parse(original.replace(/^\uFEFF/, ""));
    const entries = z.array(localProvider).parse(Array.isArray(raw) ? raw : raw?.providers);
    const next = entries.filter(p => p.id.toLowerCase() !== lower);
    if (entry) next.push(entry);
    else if (next.length === entries.length) return false;
    const updated = Array.isArray(raw) ? next : { ...raw, providers: next };
    if (original !== undefined) writePrivateAtomic(file + ".bak", original);
    writePrivateAtomic(file, JSON.stringify(updated, null, 2) + "\n");
    return true;
  });
}

export function saveLocalProvider(dataDir: string, entry: unknown) {
  const parsed = localProvider.safeParse(entry);
  if (!parsed.success) throw new Error("Invalid local provider");
  const p = parsed.data;
  if (p.credentialEnv && !safeSetting(JSON.stringify(p), [p.credentialEnv])) {
    throw new Error("Provider contains credentials");
  }
  editLocalProvider(dataDir, p.id, p);
  return p;
}

export function removeLocalProvider(dataDir: string, id: string) {
  return editLocalProvider(dataDir, id);
}

export const TEAM_PRESETS: TeamPresetInfo[] = [
  { id: "subscription-cli", title: "CLI 订阅", titleEn: "CLI subscriptions",
    description: "Gemini 规划，Codex 执行，Claude 审查。", descriptionEn: "Gemini plans, Codex works and Claude reviews." },
  { id: "cn-coding", title: "国产编程套餐", titleEn: "Chinese Coding Plans",
    description: "百炼规划，智谱给出代码建议，Ollama 审查。", descriptionEn: "Bailian plans, GLM suggests code and Ollama reviews." },
  { id: "codex-deepseek", title: "Codex 与 DeepSeek", titleEn: "Codex and DeepSeek",
    description: "DeepSeek 规划，Codex 沙箱执行和审查。", descriptionEn: "Plan with DeepSeek and run and review with Codex." },
  { id: "cn-cloud", title: "国产云端", titleEn: "Chinese cloud models",
    description: "千问规划，DeepSeek 给出代码建议，Kimi 审查。", descriptionEn: "Qwen plans, DeepSeek suggests code and Kimi reviews." },
  { id: "global-flagship", title: "国际旗舰", titleEn: "Global flagship",
    description: "Gemini 规划，OpenAI 给出代码建议，Claude 审查。", descriptionEn: "Gemini plans, OpenAI suggests code and Claude reviews." },
  { id: "local-free", title: "本地免费", titleEn: "Local models",
    description: "仅使用 Ollama 和 LM Studio。", descriptionEn: "Use only Ollama and LM Studio." },
];

export const presetSchema = z.enum(TEAM_PRESETS.map(p => p.id) as [TeamPresetId, ...TeamPresetId[]]);

const teams = {
  "subscription-cli": ["codex-cli", "gemini-cli", "claude-code"],
  "cn-coding": ["bailian-coding", "zhipu-coding", "ollama"],
  "cn-cloud": ["qwen", "deepseek", "kimi"],
  "global-flagship": ["gemini-api", "openai", "anthropic"],
  "local-free": ["ollama", "lmstudio"],
};

export function buildPresetConfig(
  presetId: TeamPresetId, currentUi = DEFAULT_CONFIG.ui, currentSec = DEFAULT_CONFIG.security,
): PluginConfig {
  const config = structuredClone({ ...DEFAULT_CONFIG, ui: currentUi, security: currentSec });
  if (presetId === "codex-deepseek") return config;
  if (!Object.hasOwn(teams, presetId)) throw new Error("未知团队预设");
  const team = teams[presetId];
  config.members = team.map(providerId => {
    const p = BUILTIN_PROVIDERS.find(x => x.id === providerId)!;
    return { id: providerId, name: p.label, providerId, model: p.defaultModel, timeoutSec: 0, enabled: true };
  });
  const chain = (i: number) => [...team.slice(i), ...team.slice(0, i)];
  config.roles.advisor.candidates = chain(presetId === "subscription-cli" ? 1 : 0);
  config.roles.worker.candidates = chain(presetId === "local-free" || presetId === "subscription-cli" ? 0 : 1);
  config.roles.reviewer.candidates = chain(team.length - 1);
  return config;
}
