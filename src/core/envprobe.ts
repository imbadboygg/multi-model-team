import { accessSync, constants, existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join, resolve } from "node:path";
import type { AdapterKind, CapabilityMode, EnvironmentProbe, MemberProbe, PluginConfig, ProviderSpec, RoleId, RoleStatus } from "../shared/types.js";
import { localPaths, modelSchema } from "./config.js";
import { loadProviderCatalog } from "./providers/catalog.js";
import { credentialValue } from "./security.js";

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

function readJson(...parts: string[]) {
  try { return JSON.parse(readFileSync(join(homedir(), ...parts), "utf8").replace(/^\uFEFF/, "")); }
  catch { return null; }
}

const present = (v: unknown) => typeof v === "string" && !!v.trim();

export function claudeUsesDeepSeek(): boolean {
  const env = readJson(".claude", "settings.json")?.env;
  return present(env?.ANTHROPIC_BASE_URL) && /deepseek/i.test(env.ANTHROPIC_BASE_URL) &&
    (present(env.ANTHROPIC_AUTH_TOKEN) || present(env.ANTHROPIC_API_KEY) || present(env.DEEPSEEK_API_KEY));
}

export function readCodexCachedModels(): string[] {
  const models = readJson(".codex", "models_cache.json")?.models;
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
  const paths = localPaths(dataDir);
  const codexPath = findCodexExecutable(paths.codexPath);
  const claudePath = findClaudeExecutable(paths.claudePath);
  const codexCachedModels = readCodexCachedModels();
  const codexLoggedIn = existsSync(join(homedir(), ".codex", "auth.json")) || present(process.env.CODEX_API_KEY);
  const usesDeepSeek = claudeUsesDeepSeek();
  const detectedCredentials = Object.fromEntries(providers.flatMap(p =>
    p.credentialEnv ? [[p.credentialEnv, !!credentialValue(p.credentialEnv)]] : []));
  function probe(m: PluginConfig["members"][number], p?: ProviderSpec): MemberProbe {
    const adapter = p?.adapter ?? "openai-chat";
    const credentialEnv = p?.credentialEnv ?? null;
    const credentialSet = !!credentialEnv && detectedCredentials[credentialEnv] === true;
    const detectedPath = adapter === "codex-cli" ? codexPath : adapter === "claude-cli" ? claudePath : null;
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
      case "claude-cli":
        if (!claudePath) return result("missing", "未找到 Claude CLI", "安装 Claude 或设置 M3T_CLAUDE_PATH");
        if (/^deepseek/i.test(m.model) && !usesDeepSeek) {
          return result("missing", "Claude 未配置 DeepSeek", "请检查 Claude 的 DeepSeek 地址和凭据");
        }
        return result("ready", usesDeepSeek ? "Claude 已配置 DeepSeek" : "已发现 Claude CLI");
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
    localProvidersPath: join(dataDir, "providers.local.json"), codexPath, claudePath, codexLoggedIn,
    claudeUsesDeepSeek: usesDeepSeek, codexCachedModels, members, detectedCredentials,
    roles: { advisor: resolveRole("advisor"), worker: resolveRole("worker"), reviewer: resolveRole("reviewer") },
  };
}
