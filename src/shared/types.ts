/**
 * v3.1 通用多模型协同插件共享类型契约（src/core 与 src/ui 的唯一事实源）
 * 支持自由增删任意 AI 成员、岗位自由指派与兜底链、以及 v1(v2.0) 配置自动迁移。
 */

export type EffortLevel =
  | "low"
  | "medium"
  | "high"
  | "xhigh"
  | "max"
  | "ultra"
  | "persistent";

export type AdapterKind =
  | "codex-cli"
  | "claude-cli"
  | "gemini-cli"
  | "openai-chat"
  | "anthropic-messages"
  | "clipboard";

export type Capability = "chat" | "read-dir" | "write-sandbox" | "review";
export type ProviderCategory = "cli" | "cloud-cn" | "cloud-global" | "local" | "manual" | "subscription";
export type RoleId = "advisor" | "worker" | "reviewer";
export type AdvisorTaskRole = "plan" | "review-logic" | "copy";
export type DeepSeekRole = AdvisorTaskRole;
export type DeepSeekProviderMode = "auto" | "claude-deepseek" | "deepseek-api" | "clipboard";
export type GptProviderMode = "auto" | "codex" | "openai-api";
export type SandboxMode = "workspace-write" | "read-only";
export type TeamPresetId = "codex-deepseek" | "cn-cloud" | "global-flagship" | "local-free" | "subscription-cli" | "cn-coding";
export type CapabilityMode = "read-only" | "workspace-write" | "suggest" | "clipboard";

export interface ProviderSpec {
  id: string;
  label: string;
  labelEn: string;
  category: ProviderCategory;
  adapter: AdapterKind;
  billingKind?: "subscription" | "api" | "free";
  docsUrl?: string;
  keyConsoleUrl?: string;
  loginCommand?: string;
  badge?: string;
  baseUrl?: string;
  credentialEnv?: string;
  apiKeyRequired?: boolean;
  defaultModel: string;
  modelSuggestions: string[];
  supportsEffort?: boolean;
  capabilities: Capability[];
  source: "builtin" | "local";
}

export interface MemberConfig {
  id: string;
  name: string;
  providerId: string;
  model: string;
  apiModel?: string;
  effort?: EffortLevel;
  timeoutSec: number; // 0 = 不限时
  enabled: boolean;
}

export interface RoleBinding {
  candidates: string[]; // 有序 memberId 候选兜底链
  deepReviewEffort?: EffortLevel;
  maxReviewRounds?: number;
}

export interface PluginConfig {
  version: 2;
  members: MemberConfig[];
  roles: Record<RoleId, RoleBinding>;
  security: {
    redactSecrets: boolean;
  };
  ui: {
    locale: "zh-CN" | "en";
  };
}

/** v2.0 (version: 1) 旧版配置结构，仅用于自动向后兼容迁移 */
export interface LegacyPluginConfigV1 {
  version: 1;
  gpt: {
    enabled: boolean;
    provider: GptProviderMode;
    model: string;
    effort: EffortLevel;
    deepReviewEffort: EffortLevel;
    timeoutSec: number;
    maxReviewRounds: number;
    codexPath: string | null;
    openaiBaseUrl: string;
  };
  deepseek: {
    enabled: boolean;
    provider: DeepSeekProviderMode;
    model: string;
    apiModel: string;
    timeoutSec: number;
    claudePath: string | null;
    apiBaseUrl: string;
  };
  security: {
    redactSecrets: boolean;
  };
  ui: {
    locale: "zh-CN" | "en";
  };
}

export interface TeamPresetInfo {
  id: TeamPresetId;
  title: string;
  titleEn: string;
  description: string;
  descriptionEn: string;
}

export type ProbeStatus = "ready" | "degraded" | "missing";

export interface MemberProbe {
  memberId: string;
  name: string;
  providerId: string;
  adapter: AdapterKind;
  enabled: boolean;
  available: boolean;
  status: ProbeStatus;
  detail: string;
  detectedPath: string | null;
  credentialEnv: string | null;
  credentialSet: boolean;
  availableModels: string[];
  capabilities: Capability[];
  fixHint: string | null;
}

export interface RoleStatus {
  roleId: RoleId;
  activeMemberId: string | null;
  activeMemberName: string | null;
  activeProviderId: string | null;
  activeModel: string | null;
  capabilityMode: CapabilityMode | "unavailable";
  status: ProbeStatus;
  detail: string;
  candidates: string[];
}

export type SecretSource = "env" | "vault" | "none";

export interface DiscoveredSubscription {
  providerId: string;
  label: string;
  installed: boolean;
  loggedIn: boolean;
  detectedPath: string | null;
  loginCommand: string;
  alreadyInMembers: boolean;
}

export interface SubscriptionDiscovery {
  scannedAt: string;
  cliSubscriptions: DiscoveredSubscription[];
  localServices: Array<{
    providerId: "ollama" | "lmstudio";
    label: string;
    baseUrl: string;
    reachable: boolean;
    models: string[];
    alreadyInMembers: boolean;
  }>;
  configuredCodingPlans: Array<{
    providerId: string;
    label: string;
    credentialEnv: string;
    source: SecretSource;
    alreadyInMembers: boolean;
  }>;
}

export interface EnvironmentProbe {
  platform: "win32" | "darwin" | "linux" | string;
  nodeVersion: string;
  dataDir: string;
  configPath: string;
  localProvidersPath: string;
  codexPath: string | null;
  claudePath: string | null;
  codexLoggedIn: boolean;
  geminiPath: string | null;
  geminiLoggedIn: boolean;
  claudeLoggedIn: boolean;
  vaultBackend: string;
  secretSources: Record<string, SecretSource>;
  claudeUsesDeepSeek: boolean;
  codexCachedModels: string[];
  members: MemberProbe[];
  roles: Record<RoleId, RoleStatus>;
  detectedCredentials: Record<string, boolean>;
}

export interface HealthCheckItem {
  memberId: string;
  name: string;
  providerId: string;
  adapter: AdapterKind;
  model: string;
  ok: boolean;
  latencyMs: number;
  message: string;
  fixHint: string | null;
}

export interface HealthCheckResult {
  checkedAt: string;
  overallOk: boolean;
  items: HealthCheckItem[];
}

export type RunKind = "advisor" | "worker" | "reviewer" | "deepseek_ask" | "gpt_worker" | "gpt_review";
export type RunStatus = "ok" | "blocked" | "error" | "timeout" | "clipboard" | "suggest";

export interface RunRecord {
  id: string;
  ts: string;
  kind: RunKind;
  roleId?: RoleId;
  memberId?: string;
  adapter?: AdapterKind;
  capabilityMode?: CapabilityMode;
  fallbackAttempts?: string[];
  roleLabel: string;
  provider: string;
  model: string;
  effort?: string;
  workdir?: string;
  sessionId?: string;
  verdict?: "PASS" | "BLOCK";
  round?: number;
  deep?: boolean;
  status: RunStatus;
  exitCode: number;
  durationMs: number;
  summary: string;
  outputFile?: string;
}

export interface RunDetail extends RunRecord {
  fullOutput: string;
}

export interface DashboardState {
  config: PluginConfig;
  diskConfig: PluginConfig;
  configRevision: string;
  envOverrides: string[];
  migratedFromV1?: boolean;
  providers: ProviderSpec[];
  presets: TeamPresetInfo[];
  env: EnvironmentProbe;
  recentRuns: RunRecord[];
  lastHealthCheck?: HealthCheckResult;
  discovery?: SubscriptionDiscovery;
}

export const DEFAULT_CONFIG: PluginConfig = {
  version: 2,
  members: [
    {
      id: "codex-main",
      name: "GPT (Codex CLI)",
      providerId: "codex-cli",
      model: "gpt-6.3-astra",
      effort: "xhigh",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "openai-fallback",
      name: "OpenAI API",
      providerId: "openai",
      model: "gpt-4.1",
      effort: "high",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "deepseek-cli",
      name: "DeepSeek (只读代码通道)",
      providerId: "claude-code",
      model: "deepseek-v4.1-flash",
      apiModel: "deepseek-flash",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "deepseek-api",
      name: "DeepSeek API",
      providerId: "deepseek",
      model: "deepseek-flash",
      timeoutSec: 0,
      enabled: true,
    },
    {
      id: "clipboard-handoff",
      name: "剪贴板接力（任意网页 AI）",
      providerId: "clipboard",
      model: "manual-web-ai",
      timeoutSec: 0,
      enabled: true,
    },
  ],
  roles: {
    advisor: {
      candidates: ["deepseek-cli", "deepseek-api", "clipboard-handoff"],
    },
    worker: {
      candidates: ["codex-main", "openai-fallback"],
    },
    reviewer: {
      candidates: ["codex-main", "openai-fallback", "deepseek-api"],
      deepReviewEffort: "ultra",
      maxReviewRounds: 2,
    },
  },
  security: {
    redactSecrets: true,
  },
  ui: {
    locale: "zh-CN",
  },
};
