import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import type { AdapterKind, CapabilityMode, EnvironmentProbe, MemberProbe, PluginConfig, ProviderSpec, RoleId, RoleStatus, SecretSource, SubscriptionDiscovery } from "../shared/types.js";
import { localPaths, modelSchema } from "./config.js";
import { loadProviderCatalog } from "./providers/catalog.js";
import { readLimitedJson } from "./providers/http.js";
import { getSecretSource, getVaultBackendInfo, hasSecret } from "./secrets.js";

function executable(path?: string | null) {
  if (!path) return null;
  try {
    const file = resolve(path);
    if (!statSync(file).isFile()) return null;
    accessSync(file, constants.X_OK);
    return file;
  } catch { return null; }
}

function latestBin(root: string, name: string) {
  try {
    const binaries = readdirSync(root).flatMap(version => {
      const file = executable(join(root, version, name));
      if (!file) return [];
      try { return [{ file, time: statSync(file).mtimeMs }]; } catch { return []; }
    });
    return binaries.sort((a, b) => b.time - a.time)[0]?.file ?? null;
  } catch { return null; }
}

function onPath(name: string) {
  const names = process.platform === "win32" ? [name + ".cmd", name + ".exe", name] : [name];
  for (const part of (process.env.PATH ?? "").split(delimiter)) {
    const dir = part.trim().replace(/^"|"$/g, "");
    if (!dir) continue;
    for (const file of names) {
      const match = executable(join(dir, file));
      if (match) return match;
    }
  }
  return null;
}

export function findCodexExecutable(customPath?: string | null): string | null {
  const preferred = executable(customPath) ?? executable(process.env.M3T_CODEX_PATH) ?? executable(process.env.CODEX_BIN);
  if (preferred) return preferred;
  if (process.platform === "win32" && process.env.LOCALAPPDATA) {
    const installed = latestBin(join(process.env.LOCALAPPDATA, "OpenAI", "Codex", "bin"), "codex.exe");
    if (installed) return installed;
  }
  if (process.platform === "darwin") {
    const installed = executable("/Applications/Codex.app/Contents/Resources/codex")
      ?? executable("/Applications/Codex.app/Contents/MacOS/codex")
      ?? latestBin(join(homedir(), "Library", "Application Support", "OpenAI", "Codex", "bin"), "codex");
    if (installed) return installed;
  }
  return executable(join(homedir(), ".codex", "bin", "codex")) ?? onPath("codex");
}

export function findClaudeExecutable(customPath?: string | null): string | null {
  const name = process.platform === "win32" ? "claude.exe" : "claude";
  return executable(customPath) ?? executable(process.env.M3T_CLAUDE_PATH) ?? executable(process.env.CLAUDE_BIN)
    ?? onPath("claude") ?? executable(join(homedir(), ".local", "bin", name));
}

export function findGeminiExecutable(customPath?: string | null): string | null {
  const bin = join(homedir(), ".local", "bin", "gemini");
  return executable(customPath) ?? executable(process.env.M3T_GEMINI_PATH) ?? executable(process.env.GEMINI_BIN)
    ?? onPath("gemini") ?? executable(bin)
    ?? (process.platform === "win32" ? executable(bin + ".cmd") ?? executable(bin + ".exe") : null);
}

export function findCliBinaries(dataDir: string) {
  const paths = localPaths(dataDir);
  return {
    codexPath: findCodexExecutable(paths.codexPath),
    claudePath: findClaudeExecutable(paths.claudePath),
    geminiPath: findGeminiExecutable(),
  };
}

export function resolveCodexConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  const custom = env.CODEX_HOME?.trim();
  return custom ? resolve(custom) : join(homedir(), ".codex");
}

export function resolveClaudeConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  const custom = env.CLAUDE_CONFIG_DIR?.trim();
  return custom ? resolve(custom) : join(homedir(), ".claude");
}

export function resolveGeminiConfigDir(env: NodeJS.ProcessEnv = process.env): string {
  const customRoot = env.GEMINI_CLI_HOME?.trim();
  return customRoot ? join(resolve(customRoot), ".gemini") : join(homedir(), ".gemini");
}

function cliStatus(dataDir: string) {
  const codexDir = resolveCodexConfigDir();
  const claudeDir = resolveClaudeConfigDir();
  const geminiDir = resolveGeminiConfigDir();
  return {
    ...findCliBinaries(dataDir),
    codexLoggedIn: existsSync(join(codexDir, "auth.json"))
      || hasSecret(dataDir, "CODEX_API_KEY"),
    // B3 修复：仅依据官方 Claude 订阅凭据文件判断订阅登录态，绝不把独立 ANTHROPIC_API_KEY 混同为 Claude 会员订阅
    claudeLoggedIn: existsSync(join(claudeDir, ".credentials.json")),
    geminiLoggedIn: existsSync(join(geminiDir, "oauth_creds.json"))
      || hasSecret(dataDir, "GEMINI_API_KEY"),
  };
}

function readJsonFile(filePath: string) {
  try { return JSON.parse(readFileSync(filePath, "utf8").replace(/^\uFEFF/, "")); }
  catch { return null; }
}

const present = (v: unknown) => typeof v === "string" && !!v.trim();

export function claudeUsesDeepSeek(): boolean {
  const env = readJsonFile(join(resolveClaudeConfigDir(), "settings.json"))?.env;
  return present(env?.ANTHROPIC_BASE_URL) && /deepseek/i.test(env.ANTHROPIC_BASE_URL) &&
    (present(env.ANTHROPIC_AUTH_TOKEN) || present(env.ANTHROPIC_API_KEY) || present(env.DEEPSEEK_API_KEY));
}

export function readCodexCachedModels(): string[] {
  const models = readJsonFile(join(resolveCodexConfigDir(), "models_cache.json"))?.models;
  const slugs = new Set<string>();
  if (Array.isArray(models)) for (const model of models) {
    const slug = modelSchema.safeParse(model?.slug);
    if (model?.visibility === "list" && slug.success) slugs.add(slug.data);
  }
  return [...slugs];
}

export function capabilityMode(adapter: AdapterKind, role: RoleId, readonly = false): CapabilityMode {
  if (adapter === "clipboard") return "clipboard";
  if (role !== "worker") return "read-only";
  if (adapter === "codex-cli") return readonly ? "read-only" : "workspace-write";
  return "suggest";
}

export function probeEnvironment(
  config: PluginConfig, dataDir: string, providers = loadProviderCatalog(dataDir),
): EnvironmentProbe {
  const vaultBackend = getVaultBackendInfo(dataDir);
  const cli = cliStatus(dataDir);
  const { codexPath, claudePath, geminiPath, codexLoggedIn, claudeLoggedIn, geminiLoggedIn } = cli;
  const codexCachedModels = readCodexCachedModels();
  const usesDeepSeek = config.members.some(m => m.providerId === "claude-code" && /^deepseek/i.test(m.model))
    && claudeUsesDeepSeek();
  const detectedCredentials: Record<string, boolean> = {};
  const secretSources: Record<string, SecretSource> = {};
  for (const { credentialEnv } of providers) {
    if (!credentialEnv) continue;
    secretSources[credentialEnv] = getSecretSource(dataDir, credentialEnv);
    detectedCredentials[credentialEnv] = secretSources[credentialEnv] !== "none";
  }
  function probe(m: PluginConfig["members"][number], p?: ProviderSpec): MemberProbe {
    const adapter = p?.adapter ?? "openai-chat";
    const credentialEnv = p?.credentialEnv ?? null;
    const credentialSet = !!credentialEnv && detectedCredentials[credentialEnv] === true;
    const detectedPath = adapter === "codex-cli" ? codexPath : adapter === "claude-cli" ? claudePath
      : adapter === "gemini-cli" ? geminiPath : null;
    const info = {
      memberId: m.id, name: m.name, providerId: m.providerId, adapter, enabled: m.enabled,
      detectedPath, credentialEnv, credentialSet, capabilities: p?.capabilities ?? [],
      availableModels: [...new Set([m.model, ...(m.apiModel ? [m.apiModel] : []),
        ...(adapter === "codex-cli" ? codexCachedModels : []), ...(p?.modelSuggestions ?? [])])],
    };
    function result(status: MemberProbe["status"], detail: string, fixHint: string | null = null): MemberProbe {
      return { ...info, available: status !== "missing", status, detail, fixHint };
    }
    if (!m.enabled) return result("missing", "成员已停用", "在面板中启用成员");
    if (!p) return result("missing", "找不到厂商", "检查 providers.local.json 或重新选择厂商");
    switch (adapter) {
      case "codex-cli":
        if (!codexPath) return result("missing", "未找到 Codex CLI", "安装 Codex 或设置 M3T_CODEX_PATH");
        return codexLoggedIn ? result("ready", "已发现 Codex 和本地登录信息")
          : result("degraded", "已发现 Codex，尚未确认登录状态", "运行 codex login 并执行连通性检测");
      case "gemini-cli":
        if (!geminiPath) return result("missing", "未找到 Gemini CLI", "安装 Gemini CLI 或设置 M3T_GEMINI_PATH");
        return geminiLoggedIn ? result("ready", "已发现 Gemini CLI 和本地登录信息")
          : result("degraded", "尚未确认 Gemini 登录状态", "运行 gemini 登录");
      case "claude-cli":
        if (!claudePath) return result("missing", "未找到 Claude CLI", "安装 Claude 或设置 M3T_CLAUDE_PATH");
        if (/^deepseek/i.test(m.model)) {
          return usesDeepSeek ? result("ready", "Claude 已配置 DeepSeek")
            : result("missing", "Claude 未配置 DeepSeek", "请检查 Claude 的 DeepSeek 地址和凭据");
        }
        return claudeLoggedIn ? result("ready", "已发现 Claude CLI 和本地登录信息")
          : result("degraded", "尚未确认 Claude 登录状态", "运行 claude auth login");
      case "clipboard":
        return result("degraded", "需手动转交提问包");
      default:
        if (p.apiKeyRequired === false) return result("ready", "无需凭据，请通过自检确认服务已启动");
        return credentialSet ? result("ready", "已检测到凭据") : result("missing", "缺少凭据", "请设置 " + credentialEnv);
    }
  }
  const members = config.members.map(m => probe(m, providers.find(p => p.id === m.providerId)));
  function resolveRole(roleId: RoleId): RoleStatus {
    const { candidates } = config.roles[roleId];
    const active = candidates.map(id => members.find(m => m.memberId === id)).find(p => p?.available);
    const mode = active ? capabilityMode(active.adapter, roleId) : "unavailable";
    const degraded = mode === "suggest" || active?.status === "degraded" || active?.memberId !== candidates[0];
    return {
      roleId, candidates: [...candidates], activeMemberId: active?.memberId ?? null,
      activeMemberName: active?.name ?? null, activeProviderId: active?.providerId ?? null,
      activeModel: config.members.find(m => m.id === active?.memberId)?.model ?? null,
      capabilityMode: mode, status: !active ? "missing" : degraded ? "degraded" : "ready",
      detail: mode === "suggest" ? "仅提供建议，无法修改工作区" : active?.detail ?? "没有可用的候选成员",
    };
  }
  return {
    platform: process.platform, nodeVersion: process.version, dataDir, configPath: join(dataDir, "config.json"),
    localProvidersPath: join(dataDir, "providers.local.json"), ...cli, secretSources, vaultBackend,
    claudeUsesDeepSeek: usesDeepSeek, codexCachedModels, members, detectedCredentials,
    roles: { advisor: resolveRole("advisor"), worker: resolveRole("worker"), reviewer: resolveRole("reviewer") },
  };
}

const services = [
  { providerId: "ollama", label: "Ollama", baseUrl: "http://127.0.0.1:11434/v1" },
  { providerId: "lmstudio", label: "LM Studio", baseUrl: "http://127.0.0.1:1234/v1" },
] as const;

export async function discoverLocalSubscriptions(
  dataDir: string, config: PluginConfig, providers = loadProviderCatalog(dataDir),
): Promise<SubscriptionDiscovery> {
  const cli = cliStatus(dataDir);
  const members = new Set(config.members.map(m => m.providerId));
  const paths = {
    "codex-cli": [cli.codexPath, cli.codexLoggedIn],
    "claude-cli": [cli.claudePath, cli.claudeLoggedIn],
    "gemini-cli": [cli.geminiPath, cli.geminiLoggedIn],
  } as const;
  const cliSubscriptions = providers.flatMap(p => {
    if (p.adapter !== "codex-cli" && p.adapter !== "claude-cli" && p.adapter !== "gemini-cli") return [];
    const [detectedPath, loggedIn] = paths[p.adapter];
    const alreadyInMembers = p.id === "claude-code"
      ? config.members.some(m => m.providerId === "claude-code" && !/^deepseek/i.test(m.model))
      : members.has(p.id);
    return [{ providerId: p.id, label: p.label, installed: !!detectedPath, loggedIn, detectedPath,
      loginCommand: p.loginCommand!, alreadyInMembers }];
  });
  const configuredCodingPlans = providers.flatMap(p => p.category === "subscription" && p.credentialEnv
    ? [{ providerId: p.id, label: p.label, credentialEnv: p.credentialEnv,
      source: getSecretSource(dataDir, p.credentialEnv), alreadyInMembers: members.has(p.id) }] : []);
  // Discovery never follows a configured endpoint or sends credentials.
  const localServices = await Promise.all(services.map(async service => {
    const info = { ...service, alreadyInMembers: members.has(service.providerId) };
    try {
      const signal = AbortSignal.timeout(400);
      const response = await fetch(service.baseUrl + "/models", { signal, redirect: "error", credentials: "omit" });
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        throw new Error("Service unavailable");
      }
      const json = await readLimitedJson(response, 64 * 1024, signal) as { data?: unknown };
      if (!Array.isArray(json?.data)) throw new Error("Invalid model list");
      const models = json.data.flatMap(item => {
        const model = modelSchema.safeParse(item?.id);
        return model.success ? [model.data] : [];
      });
      return { ...info, reachable: true, models: [...new Set(models)] };
    } catch {
      return { ...info, reachable: false, models: [] };
    }
  }));
  return { scannedAt: new Date().toISOString(), cliSubscriptions, localServices, configuredCodingPlans };
}
