import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";
import { DEFAULT_CONFIG, type PluginConfig, type ProviderSpec, type TeamPresetId, type TeamPresetInfo } from "../../shared/types.js";
import { safeSetting } from "../security.js";

function api(
  id: string, label: string, labelEn: string, category: "cloud-cn" | "cloud-global" | "local",
  baseUrl: string, credentialEnv: string | undefined, defaultModel: string, modelSuggestions: string[],
): ProviderSpec {
  return {
    id, label, labelEn, category, source: "builtin", adapter: "openai-chat",
    baseUrl, ...(credentialEnv ? { credentialEnv } : { apiKeyRequired: false }),
    defaultModel, modelSuggestions, capabilities: ["chat", "review"],
  };
}

export const BUILTIN_PROVIDERS: ProviderSpec[] = [
  {
    id: "codex-cli", label: "Codex CLI", labelEn: "Codex CLI", category: "cli", source: "builtin",
    adapter: "codex-cli", supportsEffort: true, capabilities: ["chat", "read-dir", "write-sandbox", "review"],
    defaultModel: "gpt-6.3-astra", modelSuggestions: ["gpt-6.3-astra", "gpt-6.2-sol", "gpt-6.2-astra"],
  },
  {
    id: "claude-code", label: "Claude Code", labelEn: "Claude Code", category: "cli", source: "builtin",
    adapter: "claude-cli", capabilities: ["chat", "read-dir"], defaultModel: "deepseek-v4.1-flash",
    modelSuggestions: ["deepseek-v4.1-flash", "claude-sonnet-4-5", "claude-opus-4-1"],
  },
  api("deepseek", "深度求索", "DeepSeek", "cloud-cn", "https://api.deepseek.com", "DEEPSEEK_API_KEY",
    "deepseek-flash", ["deepseek-flash", "deepseek-v4-pro", "deepseek-chat", "deepseek-reasoner"]),
  api("qwen", "通义千问", "Qwen", "cloud-cn", "https://dashscope.aliyuncs.com/compatible-mode/v1", "DASHSCOPE_API_KEY",
    "qwen-plus", ["qwen-max", "qwen-plus", "qwen3-coder-plus"]),
  api("kimi", "月之暗面", "Kimi", "cloud-cn", "https://api.moonshot.cn/v1", "MOONSHOT_API_KEY",
    "kimi-k2-0905-preview", ["kimi-k2-0905-preview", "moonshot-v1-128k"]),
  api("zhipu", "智谱", "Zhipu", "cloud-cn", "https://open.bigmodel.cn/api/paas/v4", "ZHIPUAI_API_KEY",
    "glm-4.5", ["glm-4.5", "glm-4.5-air"]),
  api("doubao", "豆包", "Doubao", "cloud-cn", "https://ark.cn-beijing.volces.com/api/v3", "ARK_API_KEY",
    "doubao-seed-1-6-250615", ["doubao-seed-1-6-250615", "doubao-1-5-pro-32k-250115"]),
  api("siliconflow", "硅基流动", "SiliconFlow", "cloud-cn", "https://api.siliconflow.cn/v1", "SILICONFLOW_API_KEY",
    "deepseek-ai/DeepSeek-V3", ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen3-Coder-480B-A35B-Instruct"]),
  { ...api("openai", "OpenAI", "OpenAI", "cloud-global", "https://api.openai.com/v1", "OPENAI_API_KEY",
    "gpt-4.1", ["gpt-4.1", "o3", "o4-mini"]), supportsEffort: true },
  { ...api("anthropic", "Anthropic", "Anthropic", "cloud-global", "https://api.anthropic.com", "ANTHROPIC_API_KEY",
    "claude-sonnet-4-5", ["claude-sonnet-4-5", "claude-opus-4-1"]), adapter: "anthropic-messages" },
  api("openrouter", "OpenRouter", "OpenRouter", "cloud-global", "https://openrouter.ai/api/v1", "OPENROUTER_API_KEY",
    "anthropic/claude-sonnet-4.5", ["anthropic/claude-sonnet-4.5", "openai/gpt-4.1", "deepseek/deepseek-r1"]),
  api("gemini-api", "Gemini API", "Gemini API", "cloud-global", "https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY",
    "gemini-2.5-pro", ["gemini-2.5-pro", "gemini-2.5-flash"]),
  api("ollama", "Ollama", "Ollama", "local", "http://127.0.0.1:11434/v1", undefined,
    "qwen2.5-coder:14b", ["qwen2.5-coder:14b", "deepseek-r1:14b", "llama3.3"]),
  api("lmstudio", "LM Studio", "LM Studio", "local", "http://127.0.0.1:1234/v1", undefined,
    "local-model", ["local-model"]),
  {
    id: "clipboard", label: "剪贴板接力", labelEn: "Clipboard", category: "manual", source: "builtin",
    adapter: "clipboard", defaultModel: "manual-web-ai", modelSuggestions: ["manual-web-ai"], capabilities: ["chat"],
  },
];

function validEndpoint(value: string): boolean {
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
const localProvider = z.object({
  id: z.string().regex(/^[\w-]{1,48}$/).refine(value => safeSetting(value)),
  label: label.optional(), labelEn: label.optional(),
  category: z.enum(["local", "cloud-cn", "cloud-global"]).optional(),
  adapter: z.enum(["openai-chat", "anthropic-messages"]),
  baseUrl: z.string().max(2048).refine(validEndpoint),
  credentialEnv: z.string().max(128).regex(/^(?!AWS_)[A-Z][A-Z0-9_]*_(?:API_KEY|API_TOKEN|AUTH_TOKEN)$/).optional(),
  apiKeyRequired: z.boolean().optional(),
  defaultModel: modelSchema, modelSuggestions: z.array(modelSchema).optional(),
  supportsEffort: z.boolean().optional(),
  source: z.literal("local").optional(),
  capabilities: z.array(z.enum(["chat", "review"])).optional(),
}).strict().refine(p => p.apiKeyRequired === false || !!p.credentialEnv);

export function loadProviderCatalog(dataDir: string): ProviderSpec[] {
  const providers = structuredClone(BUILTIN_PROVIDERS);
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
      label: p.label ?? p.id, labelEn: p.labelEn ?? p.label ?? p.id,
      modelSuggestions: p.modelSuggestions ?? [p.defaultModel], capabilities: ["chat", "review"],
    });
  }
  return providers;
}

export const TEAM_PRESETS: TeamPresetInfo[] = [
  { id: "codex-deepseek", title: "Codex 与 DeepSeek", titleEn: "Codex and DeepSeek",
    description: "DeepSeek 规划，Codex 沙箱执行和审查。", descriptionEn: "Plan with DeepSeek and run and review with Codex." },
  { id: "cn-cloud", title: "国产云端", titleEn: "Chinese cloud models",
    description: "千问规划，DeepSeek 给出代码建议，Kimi 审查。", descriptionEn: "Qwen plans, DeepSeek suggests code and Kimi reviews." },
  { id: "global-flagship", title: "国际旗舰", titleEn: "Global flagship",
    description: "Gemini 规划，OpenAI 给出代码建议，Claude 审查。", descriptionEn: "Gemini plans, OpenAI suggests code and Claude reviews." },
  { id: "local-free", title: "本地免费", titleEn: "Local models",
    description: "仅使用 Ollama 和 LM Studio。", descriptionEn: "Use only Ollama and LM Studio." },
];

const teams = {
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
  config.roles.advisor.candidates = chain(0);
  config.roles.worker.candidates = chain(presetId === "local-free" ? 0 : 1);
  config.roles.reviewer.candidates = chain(team.length - 1);
  return config;
}
