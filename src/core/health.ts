import type { EnvironmentProbe, HealthCheckItem, HealthCheckResult, PluginConfig, ProviderSpec } from "../shared/types.js";
import { probeEnvironment } from "./envprobe.js";
import { loadProviderCatalog } from "./providers/catalog.js";
import { invokeMember } from "./providers/engine.js";
import { redactSecrets } from "./security.js";

async function check(
  config: PluginConfig, providers: ProviderSpec[], env: EnvironmentProbe, memberId: string, signal?: AbortSignal,
): Promise<HealthCheckItem> {
  const start = Date.now();
  const member = config.members.find(m => m.id === memberId);
  const probe = env.members.find(p => p.memberId === memberId);
  if (!member || !probe) throw new Error("找不到指定成员");
  const provider = providers.find(p => p.id === member.providerId);
  const item: HealthCheckItem = {
    memberId, name: member.name, providerId: member.providerId, adapter: probe.adapter, model: member.model,
    ok: false, latencyMs: 0, message: probe.detail, fixHint: probe.fixHint,
  };
  if (!provider || !probe.available || probe.adapter === "clipboard") return item;
  try {
    const result = await invokeMember({
      dataDir: env.dataDir, member, probe, provider, role: "advisor", model: member.model, signal, health: true,
      timeoutSec: Math.min(member.timeoutSec || 45, 45), effort: "low",
      system: "Reply briefly.", task: "只回复 OK，不使用工具，不读写文件。",
    });
    item.model = result.model;
    item.ok = result.status === "ok" && /^OK[.。!！]?$/i.test(result.output.trim());
    item.message = item.ok ? "连通正常" : result.status === "ok" ? "模型未按预期回复 OK"
      : redactSecrets(result.output).slice(0, 240);
  } catch {
    item.message = "无法启动连通性检测";
  }
  item.latencyMs = Date.now() - start;
  item.fixHint = item.ok ? null : "请检查模型名、服务地址、登录凭据和网络连接";
  return item;
}

export async function probeSingleMember(
  config: PluginConfig, dataDir: string, providers: ProviderSpec[], memberId: string, signal?: AbortSignal,
): Promise<HealthCheckItem> {
  return check(config, providers, probeEnvironment(config, dataDir, providers), memberId, signal);
}

export async function runHealthCheck(
  config: PluginConfig, dataDir: string, providers = loadProviderCatalog(dataDir), signal?: AbortSignal,
): Promise<HealthCheckResult> {
  const env = probeEnvironment(config, dataDir, providers);
  const ids = new Set(Object.values(env.roles).flatMap(r => r.activeMemberId ? [r.activeMemberId] : []));
  const items = await Promise.all([...ids].map(id => check(config, providers, env, id, signal)));
  const overallOk = Object.values(env.roles).every(r => !!r.activeMemberId) && items.every(item => item.ok);
  return { checkedAt: new Date().toISOString(), overallOk, items };
}
