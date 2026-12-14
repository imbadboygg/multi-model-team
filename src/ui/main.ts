import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
import type { CliLoginProviderId, CliLoginStatus } from "../core/cli-login";
import type {
  DashboardState,
  EffortLevel,
  HealthCheckItem,
  HealthCheckResult,
  MemberConfig,
  PluginConfig,
  ProviderSpec,
  RoleId,
  RunDetail,
  SecretSource,
  SubscriptionDiscovery,
  TeamPresetId,
} from "../shared/types";
import { DEFAULT_CONFIG } from "../shared/types";

type TabId = "overview" | "members" | "roles" | "history" | "guide";

const EFFORT_LEVELS: EffortLevel[] = [
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
  "persistent",
];

const TEXT = {
  "zh-CN": {
    title: "多模型协同团队",
    subtitle: "自由组合任意 AI · 按岗位自动分工与兜底",
    tabOverview: "总览与套餐",
    tabMembers: "AI 成员池",
    tabRoles: "岗位指派与安全",
    tabHistory: "协同历史",
    tabGuide: "接入指南",
    refresh: "刷新",
    runHealth: "一键连通自检",
    runningHealth: "自检中…",
    save: "保存全部更改",
    saving: "保存中…",
    savedToast: "配置已保存并生效",
    presetToast: "已切换团队套餐",
    noChangesToast: "没有未保存的改动",
    healthDone: "连通性自检已完成",
    clearedToast: "历史记录已清空",
    copiedToast: "已复制到剪贴板",
    ready: "已就绪",
    degraded: "降级可用",
    missing: "未就绪",
    alwaysOn: "常驻总管",
    presetsTitle: "一键切换团队套餐（新手推荐）",
    applyPreset: "套用",
    confirmPreset: "确认替换成员？",
    rolesOverview: "当前岗位阵容（总管 + 3 岗位）",
    advisorName: "架构军师",
    advisorDesc: "背靠背规划 · 逻辑挑刺 · 文案润色",
    workerName: "执行工程师",
    workerDesc: "独立后端 · 算法实现 · 疑难排查",
    reviewerName: "代码审查员",
    reviewerDesc: "上线前分级质检 · 最多 2 轮防卡死",
    healthTitle: "连通性实测结果",
    healthEmpty: "点击右上角「一键连通自检」，向当前各岗位主力 AI 发送一条轻量测试验证通路与延迟。",
    quickActionsTitle: "在当前对话中一键发起协同",
    quickPlan: "让军师背靠背出方案",
    quickWorker: "派执行员写独立模块",
    quickReview: "让审查员检查改动",
    addMemberTitle: "添加新的 AI 成员（订阅套餐优先 · 免配环境变量）",
    addMemberBtn: "添加到成员池",
    memberNameLabel: "成员名称",
    modelLabel: "模型名",
    effortLabel: "推理深度",
    timeoutLabel: "超时秒数（0 = 不限时）",
    testOne: "单测连通",
    testingOne: "测试中…",
    deleteMember: "移除",
    rolesRoutingTitle: "岗位候选兜底链（首位为主力，失败自动顺延）",
    addCandidate: "加入候选",
    secUiTitle: "安全与界面偏好",
    redactLabel: "历史落盘与展示时自动脱敏密钥（强烈推荐开启）",
    langLabel: "面板语言",
    keysSafety: "安全红线：密钥绝不写入 config.json，也不会通过 MCP 工具暴露给大模型；可在本机安全密钥仓（免重启）或环境变量中配置。",
    scanSubs: "扫描本机订阅",
    scanningSubs: "扫描中…",
    subRadarTitle: "本机 CLI 与本地模型扫描（状态与一键接入）",
    openVaultBtn: "打开本机安全录入窗口（免配环境变量）",
    copyWizardBtn: "复制终端一键向导命令",
    saveVaultBtn: "存入本机密钥仓（免重启）",
    clearVaultBtn: "清除密钥仓",
    vaultSavedToast: "已加密存入本机密钥仓，无需重启即生效",
    vaultDeletedToast: "已从本机密钥仓移除",
    addRelayTitle: "+ 添加自定义订阅 / 中转站",
    saveRelayBtn: "保存中转并生效",
    relaySavedToast: "已保存自定义订阅中转",
    relayRemovedToast: "已移除自定义中转",
    quickAddBtn: "+ 一键加入",
    alreadyAdded: "已在成员池",
    copyLoginBtn: "复制登录命令",
    oneClickLoginBtn: "一键网页登录",
    oneClickLoginTerminalBtn: "打开终端登录",
    loggingInBtn: "登录中…",
    openLoginWindowBtn: "打开一键登录窗口",
    getKeyBtn: "1. 去官网领 Key ↗",
    groupSubs: "会员订阅 & Coding Plan（最省钱）",
    groupCloud: "按量云端 API",
    groupLocal: "本地免费 & 网页兜底",
    allRuns: "全部",
    filterAdvisor: "军师",
    filterWorker: "执行",
    filterReviewer: "审查",
    clearHistory: "清空历史",
    confirmClear: "确认清空？",
    noHistory: "暂无协同记录。调用一次任意 AI 岗位后，记录会自动出现在这里。",
    detailTitle: "运行详情（已脱敏）",
    detailTitleOff: "运行详情（未开启脱敏）",
    copySession: "复制会话 ID",
    guideTitle: "按你当前 AI 阵容生成的接入命令",
  },
  en: {
    title: "Multi-Model Team",
    subtitle: "Mix & Match Any AI · Flexible Role Routing & Fallbacks",
    tabOverview: "Overview & Presets",
    tabMembers: "AI Members",
    tabRoles: "Roles & Security",
    tabHistory: "History",
    tabGuide: "Setup Guide",
    refresh: "Refresh",
    runHealth: "Health Check",
    runningHealth: "Checking…",
    save: "Save Changes",
    saving: "Saving…",
    savedToast: "Configuration saved",
    presetToast: "Team preset applied",
    noChangesToast: "No unsaved changes",
    healthDone: "Health check finished",
    clearedToast: "History cleared",
    copiedToast: "Copied to clipboard",
    ready: "Ready",
    degraded: "Degraded",
    missing: "Unavailable",
    alwaysOn: "Host Active",
    presetsTitle: "One-Click Team Presets",
    applyPreset: "Apply",
    confirmPreset: "Replace members?",
    rolesOverview: "Active Role Lineup (Host + 3 Roles)",
    advisorName: "Advisor",
    advisorDesc: "Independent Planning · Logic Review · Copy",
    workerName: "Worker",
    workerDesc: "Backend Modules · Algorithms · Debugging",
    reviewerName: "Reviewer",
    reviewerDesc: "Pre-Merge Graded Review · 2-Round Cap",
    healthTitle: "Live Connectivity Results",
    healthEmpty: "Click 'Health Check' to run a lightweight read-only probe against active role members.",
    quickActionsTitle: "Quick Actions in Current Conversation",
    quickPlan: "Back-to-back Plan with Advisor",
    quickWorker: "Delegate Module to Worker",
    quickReview: "Review Changes with Reviewer",
    addMemberTitle: "Add a New AI Member (Subscriptions First · Zero Env Hassle)",
    addMemberBtn: "Add Member",
    memberNameLabel: "Display Name",
    modelLabel: "Model ID",
    effortLabel: "Reasoning Effort",
    timeoutLabel: "Timeout sec (0 = unlimited)",
    testOne: "Test",
    testingOne: "Testing…",
    deleteMember: "Remove",
    rolesRoutingTitle: "Role Fallback Chains (First = Primary, auto-fallback in order)",
    addCandidate: "Add",
    secUiTitle: "Security & UI Preferences",
    redactLabel: "Redact API keys & tokens in stored and displayed history (recommended)",
    langLabel: "Dashboard Language",
    keysSafety: "Security guardrail: secrets are never stored in config.json or exposed to LLM MCP tools. Save them via the local encrypted vault (no restart) or host env vars.",
    scanSubs: "Scan Local Subscriptions",
    scanningSubs: "Scanning…",
    subRadarTitle: "Local CLI & Free Model Scanner",
    openVaultBtn: "Open Local Secure Vault Window",
    copyWizardBtn: "Copy CLI Setup Command",
    saveVaultBtn: "Save to Local Vault (Instant)",
    clearVaultBtn: "Clear Vault Key",
    vaultSavedToast: "Saved encrypted to local vault — active immediately",
    vaultDeletedToast: "Removed from local vault",
    addRelayTitle: "+ Add Custom Subscription Relay",
    saveRelayBtn: "Save Relay",
    relaySavedToast: "Custom subscription relay saved",
    relayRemovedToast: "Custom relay removed",
    quickAddBtn: "+ Quick Add",
    alreadyAdded: "Added",
    copyLoginBtn: "Copy Login Cmd",
    oneClickLoginBtn: "One-Click Login",
    oneClickLoginTerminalBtn: "Open Terminal Login",
    loggingInBtn: "Signing in…",
    openLoginWindowBtn: "Open Login Window",
    getKeyBtn: "1. Get Key on Official Site ↗",
    groupSubs: "Subscriptions & Coding Plans",
    groupCloud: "Pay-as-you-go Cloud APIs",
    groupLocal: "Local Free & Manual Relay",
    allRuns: "All",
    filterAdvisor: "Advisor",
    filterWorker: "Worker",
    filterReviewer: "Reviewer",
    clearHistory: "Clear History",
    confirmClear: "Confirm Clear?",
    noHistory: "No collaboration runs yet. Records appear automatically after invoking any role.",
    detailTitle: "Run Detail (Redacted)",
    detailTitleOff: "Run Detail (Redaction OFF)",
    copySession: "Copy Session ID",
    guideTitle: "Setup Commands Tailored to Your Active Members",
  },
} as const;

let state: DashboardState | null = null;
let baselineDiskConfig: PluginConfig = structuredClone(DEFAULT_CONFIG);
let draftConfig: PluginConfig = structuredClone(DEFAULT_CONFIG);
let activeTab: TabId = "overview";
let historyFilter: "all" | RoleId = "all";
let selectedRunId: string | null = null;
let selectedRunDetail: RunDetail | null = null;
let detailRequestSeq = 0;
let isCheckingHealth = false;
let probingMemberId: string | null = null;
let memberProbeResults: Record<string, HealthCheckItem> = {};
let isSaving = false;
let pendingPresetId: TeamPresetId | null = null;
let confirmClearPending = false;
let newProviderId = "bailian-coding";
let newMemberName = "阿里云百炼 Coding Plan";
let newMemberModel = "qwen3-coder-plus";
let newMemberEffort: EffortLevel = "high";
let discovery: SubscriptionDiscovery | null = null;
let isScanningSubs = false;
let isMutatingVault = false;
let showRelayDrawer = false;
let cliLoginState: CliLoginStatus | null = null;
let cliLoginPollTimer: number | undefined;
let isStartingCliLogin = false;
let toastTimer: number | undefined;
let toastMessage = "";
let canSendMessage = false;

const app = new App({ name: "multi-model-team", version: "3.1.1" }, {});
const isHttpMode = Boolean((window as unknown as { __M3T_HTTP_MODE__?: boolean }).__M3T_HTTP_MODE__);
const PROOF_STORAGE_KEY = "m3t_dash_proof";
let httpSessionProof = "";

interface ToolResponse<T> {
  isError?: boolean;
  content?: Array<{ type: string; text?: string }>;
  structuredContent?: T;
}

async function callPanelTool<T>(name: string, args: Record<string, unknown>): Promise<ToolResponse<T>> {
  if (!isHttpMode) {
    return (await app.callServerTool({ name, arguments: args })) as ToolResponse<T>;
  }
  const res = await fetch("/api/tool", {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-M3T-Request": "1",
      "X-M3T-Proof": httpSessionProof,
    },
    body: JSON.stringify({ name, arguments: args }),
  });
  const data = (await res.json().catch(() => ({}))) as ToolResponse<T> & { error?: string };
  if (!res.ok) {
    return { isError: true, content: [{ type: "text", text: data.error || `HTTP ${res.status}` }] };
  }
  return data;
}

function esc(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isEn() {
  return draftConfig.ui.locale === "en";
}

function t() {
  return TEXT[isEn() ? "en" : "zh-CN"];
}

function updateToastDom() {
  const slot = document.getElementById("toast-slot");
  if (slot) {
    slot.innerHTML = toastMessage ? `<div class="toast">${esc(toastMessage)}</div>` : "";
  }
}

function bindCliLoginBannerEvents(scope: ParentNode) {
  const dismissLoginBtn = scope.querySelector<HTMLButtonElement>("#btn-dismiss-login");
  if (dismissLoginBtn) {
    dismissLoginBtn.onclick = () => {
      stopCliLoginPolling();
      cliLoginState = null;
      render();
    };
  }
  bindExternalLinks(scope);
}

function bindExternalLinks(scope: ParentNode) {
  if (isHttpMode) return;
  scope.querySelectorAll<HTMLAnchorElement>("a[data-open-url]").forEach((link) => {
    link.onclick = (e) => {
      const url = link.dataset.openUrl;
      if (!url) return;
      e.preventDefault();
      void openExternalUrl(url);
    };
  });
}

function updateCliLoginBannerDom() {
  const slot = document.getElementById("cli-login-banner-slot");
  if (slot) {
    slot.innerHTML = renderCliLoginBanner();
    bindCliLoginBannerEvents(slot);
  }
}

function showToast(msg: string, durationMs = 3000) {
  toastMessage = msg;
  if (document.getElementById("toast-slot")) updateToastDom();
  else render();
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage = "";
    updateToastDom();
  }, durationMs);
}

function extractToolError(res: ToolResponse<unknown>, fallback: string): string {
  const text = res.content?.find((c) => c.type === "text" && c.text)?.text;
  return text || fallback;
}

function providerById(id: string): ProviderSpec | undefined {
  return state?.providers.find((p) => p.id === id);
}

function memberProbeById(id: string) {
  return state?.env.members.find((m) => m.memberId === id);
}

function statusBadge(status: "ready" | "degraded" | "missing") {
  const tr = t();
  if (status === "ready") return `<span class="badge badge-ok">● ${esc(tr.ready)}</span>`;
  if (status === "degraded") return `<span class="badge badge-warn">◐ ${esc(tr.degraded)}</span>`;
  return `<span class="badge badge-err">○ ${esc(tr.missing)}</span>`;
}

function capabilityBadge(mode: string) {
  const map: Record<string, [string, string]> = {
    "workspace-write": ["badge-ok", isEn() ? "Sandbox Write" : "沙箱可改代码"],
    "read-only": ["badge-info", isEn() ? "Read-Only" : "只读看代码"],
    suggest: ["badge-warn", isEn() ? "API Suggest" : "API 建议模式"],
    clipboard: ["badge-info", isEn() ? "Clipboard" : "剪贴板接力"],
    unavailable: ["badge-err", isEn() ? "Unavailable" : "不可用"],
  };
  const [cls, label] = map[mode] ?? ["badge-info", mode];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

function runStatusBadge(status: string, verdict?: string) {
  if (verdict === "PASS") return `<span class="badge badge-ok">PASS</span>`;
  if (verdict === "BLOCK") return `<span class="badge badge-err">BLOCK</span>`;
  if (status === "ok") return `<span class="badge badge-ok">OK</span>`;
  if (status === "suggest") return `<span class="badge badge-warn">SUGGEST</span>`;
  if (status === "clipboard") return `<span class="badge badge-info">CLIPBOARD</span>`;
  if (status === "timeout") return `<span class="badge badge-warn">TIMEOUT</span>`;
  return `<span class="badge badge-err">${esc(status.toUpperCase())}</span>`;
}

function formatDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return "<1s";
  if (ms < 1000) return `${ms}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function formatTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString(isEn() ? "en-US" : "zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
  } catch {
    return iso;
  }
}

function hasUnsavedChanges(): boolean {
  return JSON.stringify(draftConfig) !== JSON.stringify(baselineDiskConfig);
}

function syncFromState(next: DashboardState) {
  const prevRedact = state?.config.security.redactSecrets;
  state = next;
  const disk = next.diskConfig ?? next.config;
  baselineDiskConfig = structuredClone(disk);
  draftConfig = structuredClone(disk);
  if (prevRedact !== undefined && prevRedact !== next.config.security.redactSecrets) {
    detailRequestSeq++;
    selectedRunDetail = null;
    if (selectedRunId) {
      const id = selectedRunId;
      render();
      void handleSelectRun(id);
      return;
    }
  }
  render();
}

async function fetchState() {
  try {
    const res = await callPanelTool<DashboardState>("app_get_state", {});
    if (res.isError) {
      showToast(extractToolError(res, "刷新失败"));
      return;
    }
    if (res.structuredContent?.config && res.structuredContent?.env) {
      syncFromState(res.structuredContent);
    }
  } catch (err) {
    showToast(`刷新失败: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function handleSaveConfig() {
  if (!hasUnsavedChanges()) {
    showToast(t().noChangesToast);
    return;
  }
  isSaving = true;
  render();
  try {
    const res = await callPanelTool<DashboardState>("app_save_config", {
      config: draftConfig as unknown as Record<string, unknown>,
      expectedRevision: state?.configRevision,
    });
    if (res.isError) {
      showToast(extractToolError(res, "保存失败，请先刷新后重试"));
      return;
    }
    if (res.structuredContent?.config) {
      syncFromState(res.structuredContent);
    }
    showToast(t().savedToast);
  } catch (err) {
    showToast(`保存失败: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    isSaving = false;
    render();
  }
}

async function handleApplyPreset(presetId: TeamPresetId) {
  if (pendingPresetId !== presetId) {
    pendingPresetId = presetId;
    render();
    return;
  }
  pendingPresetId = null;
  isSaving = true;
  render();
  try {
    const res = await callPanelTool<DashboardState>("app_apply_preset", {
      presetId,
      expectedRevision: state?.configRevision,
    });
    if (res.isError) {
      showToast(extractToolError(res, "套用套餐失败"));
      return;
    }
    if (res.structuredContent?.config) {
      syncFromState(res.structuredContent);
    }
    showToast(t().presetToast);
  } catch (err) {
    showToast(`套用套餐失败: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    isSaving = false;
    render();
  }
}

async function handleRunHealthCheck() {
  isCheckingHealth = true;
  render();
  try {
    const res = await callPanelTool<HealthCheckResult>("app_run_health_check", {});
    if (res.isError) {
      showToast(extractToolError(res, "自检失败"));
      return;
    }
    if (res.structuredContent && state) {
      state = { ...state, lastHealthCheck: res.structuredContent };
      for (const item of res.structuredContent.items) {
        memberProbeResults[item.memberId] = item;
      }
    }
    showToast(t().healthDone);
  } catch (err) {
    showToast(`自检失败: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    isCheckingHealth = false;
    render();
  }
}

async function handleProbeSingleMember(memberId: string) {
  if (hasUnsavedChanges()) {
    showToast(isEn() ? "Save changes before probing this member" : "请先点「保存全部更改」再测该成员");
    return;
  }
  probingMemberId = memberId;
  render();
  try {
    const res = await callPanelTool<HealthCheckItem>("app_probe_member", { memberId });
    if (res.isError) {
      showToast(extractToolError(res, "测试失败"));
      return;
    }
    if (res.structuredContent) {
      memberProbeResults[memberId] = res.structuredContent;
      showToast(`${res.structuredContent.name}: ${res.structuredContent.ok ? "PASS" : res.structuredContent.message}`);
    }
  } catch (err) {
    showToast(`测试失败: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    probingMemberId = null;
    render();
  }
}

async function handleSelectRun(id: string) {
  const seq = ++detailRequestSeq;
  selectedRunId = id;
  selectedRunDetail = null;
  render();
  try {
    const res = await callPanelTool<RunDetail>("app_get_run_detail", { id });
    if (seq !== detailRequestSeq || selectedRunId !== id) return;
    if (res.isError) {
      showToast(extractToolError(res, "读取详情失败"));
      selectedRunId = null;
      render();
      return;
    }
    selectedRunDetail = res.structuredContent ?? null;
  } catch (err) {
    if (seq !== detailRequestSeq || selectedRunId !== id) return;
    showToast(`读取详情失败: ${err instanceof Error ? err.message : String(err)}`);
  }
  render();
}

async function handleClearHistory() {
  if (!confirmClearPending) {
    confirmClearPending = true;
    render();
    return;
  }
  confirmClearPending = false;
  try {
    const res = await callPanelTool<{ ok?: boolean }>("app_clear_history", { confirm: true });
    if (res.isError) {
      showToast(extractToolError(res, "清空失败"));
      return;
    }
    selectedRunId = null;
    selectedRunDetail = null;
    await fetchState();
    showToast(t().clearedToast);
  } catch (err) {
    showToast(`清空失败: ${err instanceof Error ? err.message : String(err)}`);
  }
}

async function sendQuickPrompt(promptText: string) {
  if (!canSendMessage) return;
  try {
    await app.sendMessage({
      role: "user",
      content: [{ type: "text", text: promptText }],
    });
  } catch (err) {
    showToast(`发送失败: ${err instanceof Error ? err.message : String(err)}`);
  }
}

function addNewMemberToDraft() {
  if (draftConfig.members.length >= 20) {
    showToast("最多支持 20 个 AI 成员");
    return;
  }
  const spec = providerById(newProviderId);
  if (!spec) return;
  const baseSlug = newProviderId.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  let idx = 1;
  let id = `${baseSlug}-${idx}`;
  const used = new Set(draftConfig.members.map((m) => m.id));
  while (used.has(id)) {
    idx++;
    id = `${baseSlug}-${idx}`;
  }
  const member: MemberConfig = {
    id,
    name: newMemberName.trim() || (isEn() ? spec.labelEn : spec.label),
    providerId: spec.id,
    model: newMemberModel.trim() || spec.defaultModel,
    timeoutSec: 0,
    enabled: true,
  };
  if (spec.supportsEffort) member.effort = newMemberEffort;
  draftConfig.members.push(member);
  showToast(isEn() ? `Added ${member.name} — click Save to apply` : `已添加「${member.name}」，请点「保存全部更改」生效`);
  render();
}

async function callHttpBroker<T>(
  path: "/api/secret" | "/api/provider" | "/api/discover" | "/api/cli-login" | "/api/cli-login-status",
  method: "POST" | "DELETE",
  body: Record<string, unknown>,
  timeoutMs?: number,
): Promise<{ ok: boolean; error?: string; data?: T }> {
  const controller = timeoutMs && timeoutMs > 0 ? new AbortController() : null;
  const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-M3T-Request": "1",
        "X-M3T-Proof": httpSessionProof,
      },
      body: JSON.stringify(body),
      ...(controller ? { signal: controller.signal } : {}),
    });
    const data = (await res.json().catch(() => ({}))) as T & { ok?: boolean; error?: string };
    if (!res.ok) return { ok: false, error: data.error || `HTTP ${res.status}` };
    return { ok: true, data };
  } finally {
    if (timer !== undefined) window.clearTimeout(timer);
  }
}

function safeHttpsUrl(url?: string): string | null {
  if (!url || !/^https:\/\/[^\s"'<>]+$/i.test(url)) return null;
  try {
    const u = new URL(url);
    return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
  } catch {
    return null;
  }
}

function stopCliLoginPolling() {
  if (cliLoginPollTimer !== undefined) {
    window.clearTimeout(cliLoginPollTimer);
    cliLoginPollTimer = undefined;
  }
}

// B1 彻底修复：凭据、中转、登录与轮询刷新永远只更新环境/探测/厂商/历史视图，
// 绝不改写 draftConfig、baselineDiskConfig 或 configRevision，防止任何后台刷新破坏草稿或跨窗口错写成员。
function mergeLiveEnvironmentState(next: DashboardState) {
  if (!state) {
    syncFromState(next);
    return;
  }
  state = {
    ...state,
    env: next.env,
    providers: next.providers,
    presets: next.presets,
    recentRuns: next.recentRuns,
    lastHealthCheck: next.lastHealthCheck,
  };
}

function isEditingSensitiveForm(): boolean {
  if (showRelayDrawer) return true;
  const active = document.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select";
}

function renderOrPatchBanner() {
  if (isEditingSensitiveForm()) {
    updateCliLoginBannerDom();
  } else {
    render();
  }
}

const MAX_LOGIN_POLL_MS = 210_000;
let cliLoginPollDeadline = 0;

function scheduleNextCliLoginPoll() {
  stopCliLoginPolling();
  if (!isHttpMode || cliLoginState?.status !== "running") return;
  if (Date.now() >= cliLoginPollDeadline) {
    cliLoginState = {
      ...cliLoginState,
      status: "failed",
      finishedAt: new Date().toISOString(),
      message: isEn() ? "Login polling timed out — click Scan to recheck." : "等待登录超时，如已完成授权请点击「扫描本机订阅」刷新状态。",
    };
    renderOrPatchBanner();
    return;
  }
  cliLoginPollTimer = window.setTimeout(() => void pollCliLoginStatus(), 1500);
}

async function pollCliLoginStatus() {
  cliLoginPollTimer = undefined;
  if (!isHttpMode) return;
  const remaining = cliLoginState?.status === "running"
    ? Math.max(1000, Math.min(15_000, cliLoginPollDeadline - Date.now()))
    : 15_000;
  try {
    const res = await callHttpBroker<{
      login?: CliLoginStatus;
      state?: DashboardState;
      discovery?: SubscriptionDiscovery;
    }>("/api/cli-login-status", "POST", {}, remaining);
    if (!res.ok || !res.data?.login) {
      if (cliLoginState?.status === "running") {
        cliLoginState = {
          ...cliLoginState,
          status: "failed",
          finishedAt: new Date().toISOString(),
          message: res.error || (isEn() ? "Lost connection to login service." : "查询登录状态失败，请刷新页面后重试。"),
        };
      }
      renderOrPatchBanner();
      return;
    }
    const prevStatus = cliLoginState?.status;
    cliLoginState = res.data.login;
    if (res.data.discovery) discovery = res.data.discovery;
    if (res.data.state?.config) mergeLiveEnvironmentState(res.data.state);

    renderOrPatchBanner();

    if (cliLoginState.status === "running") {
      scheduleNextCliLoginPoll();
    } else if (prevStatus === "running" && cliLoginState.status === "succeeded") {
      showToast(isEn() ? "Sign-in succeeded! Status refreshed." : "登录成功！状态已自动刷新为已就绪");
    } else if (prevStatus === "running" && cliLoginState.status === "failed") {
      showToast(cliLoginState.message || (isEn() ? "Sign-in failed" : "登录未完成"));
    }
  } catch {
    if (cliLoginState?.status === "running") {
      cliLoginState = {
        ...cliLoginState,
        status: "failed",
        finishedAt: new Date().toISOString(),
        message: isEn() ? "Network error while checking login status." : "轮询登录状态时连接中断，请点击「扫描本机订阅」确认结果。",
      };
      renderOrPatchBanner();
    }
  }
}

async function handleStartCliLogin(providerId: CliLoginProviderId) {
  if (!isHttpMode) {
    await handleOpenVaultPanel();
    return;
  }
  isStartingCliLogin = true;
  render();
  try {
    const res = await callHttpBroker<{
      login?: CliLoginStatus;
      state?: DashboardState;
    }>("/api/cli-login", "POST", { providerId });
    if (!res.ok || !res.data?.login) {
      showToast(res.error || (isEn() ? "Could not start CLI login" : "无法启动登录，请检查 CLI 是否已安装"));
      return;
    }
    cliLoginState = res.data.login;
    if (res.data.state?.config) mergeLiveEnvironmentState(res.data.state);
    if (cliLoginState.status === "running") {
      cliLoginPollDeadline = Date.now() + MAX_LOGIN_POLL_MS;
      scheduleNextCliLoginPoll();
      showToast(isEn() ? "Opened official browser login — waiting for completion…" : "已拉起官方网页登录，完成后将自动变绿灯…");
    } else if (cliLoginState.status === "opened_terminal") {
      showToast(cliLoginState.message);
    } else if (cliLoginState.status === "succeeded") {
      void handleDiscoverSubscriptions(true);
      showToast(isEn() ? "Sign-in succeeded!" : "登录成功！");
    } else if (cliLoginState.status === "failed") {
      showToast(cliLoginState.message || "登录失败");
    }
  } catch {
    showToast(isEn() ? "Network error starting CLI login" : "启动登录时连接面板失败");
  } finally {
    isStartingCliLogin = false;
    render();
  }
}

async function copyText(text: string, silent = false): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    if (!silent) showToast(t().copiedToast);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      if (ok) {
        if (!silent) showToast(t().copiedToast);
        return true;
      }
    } catch {
      /* ignore */
    }
    if (!silent) showToast(text, 8000);
    return false;
  }
}

async function openExternalUrl(rawUrl: string) {
  const url = safeHttpsUrl(rawUrl);
  if (!url) return;
  if (!isHttpMode) {
    try {
      const res = await app.openLink({ url });
      if (!res?.isError) {
        showToast(isEn() ? "Opened official page in your browser" : "已在系统浏览器打开官网页面");
        return;
      }
    } catch {
      /* Host denied or unsupported — fall back to clipboard */
    }
    const copied = await copyText(url, true);
    showToast(
      copied
        ? (isEn() ? `Copied official link — paste in browser: ${url}` : `已自动复制官网网址，请粘贴到浏览器打开：${url}`)
        : (isEn() ? `Open in browser: ${url}` : `请复制此网址到浏览器打开：${url}`),
      8000,
    );
  }
}

async function handleDiscoverSubscriptions(silent = false) {
  isScanningSubs = true;
  if (!silent) render();
  try {
    if (isHttpMode) {
      const res = await callHttpBroker<{ discovery?: SubscriptionDiscovery }>("/api/discover", "POST", {});
      if (res.ok && res.data?.discovery) {
        discovery = res.data.discovery;
      } else if (!silent) {
        showToast(res.error || "扫描失败");
      }
    } else {
      const res = await callPanelTool<SubscriptionDiscovery>("app_discover_subscriptions", {});
      if (!res.isError && res.structuredContent) {
        discovery = res.structuredContent;
      } else if (!silent) {
        showToast(extractToolError(res, "扫描失败"));
      }
    }
  } catch (err) {
    if (!silent) showToast(`扫描失败: ${err instanceof Error ? err.message : String(err)}`);
  } finally {
    isScanningSubs = false;
    render();
  }
}

async function handleOpenVaultPanel() {
  try {
    const res = await callPanelTool<{ opened?: boolean; fallbackCommand?: string }>("app_open_vault_panel", {});
    if (res.isError) {
      showToast(extractToolError(res, "打开安全录入窗口失败，请在终端运行 node scripts/add-subscription.mjs"));
      return;
    }
    const text = res.content?.find((c) => c.type === "text" && c.text)?.text;
    showToast(text || (isEn() ? "Opened local secure vault window in browser" : "已在浏览器打开本机安全录入窗口"));
  } catch {
    showToast(isEn() ? "Run: node scripts/add-subscription.mjs" : "请在终端运行：node scripts/add-subscription.mjs");
  }
}

async function handleSaveVaultSecret(envName: string, inputEl: HTMLInputElement | null) {
  const value = inputEl?.value.trim() ?? "";
  if (!value) {
    showToast(isEn() ? "Please paste a valid key first" : "请先粘贴有效密钥");
    return;
  }
  isMutatingVault = true;
  render();
  try {
    const res = await callHttpBroker<{ state?: DashboardState }>("/api/secret", "POST", { envName, value });
    if (inputEl) inputEl.value = "";
    if (!res.ok) {
      showToast(res.error || "保存密钥失败");
      return;
    }
    if (res.data?.state?.config) mergeLiveEnvironmentState(res.data.state);
    void handleDiscoverSubscriptions(true);
    showToast(`${envName}: ${t().vaultSavedToast}`);
  } finally {
    isMutatingVault = false;
    render();
  }
}

async function handleDeleteVaultSecret(envName: string) {
  isMutatingVault = true;
  render();
  try {
    const res = await callHttpBroker<{ state?: DashboardState }>("/api/secret", "DELETE", { envName });
    if (!res.ok) {
      showToast(res.error || "清除密钥失败");
      return;
    }
    if (res.data?.state?.config) mergeLiveEnvironmentState(res.data.state);
    void handleDiscoverSubscriptions(true);
    showToast(`${envName}: ${t().vaultDeletedToast}`);
  } finally {
    isMutatingVault = false;
    render();
  }
}

async function handleSaveCustomRelay() {
  const get = (id: string) => (document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null)?.value.trim() ?? "";
  const label = get("relay-label");
  const rawId = get("relay-id") || label.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || `sub-${Date.now().toString(36)}`;
  const baseUrl = get("relay-url");
  const adapter = get("relay-adapter") === "anthropic-messages" ? "anthropic-messages" : "openai-chat";
  const defaultModel = get("relay-model");
  const rawEnv = get("relay-env").toUpperCase();
  const autoEnv = `M3T_RELAY_${rawId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY`;
  const secretEl = document.getElementById("relay-secret") as HTMLInputElement | null;
  const secretValue = secretEl?.value.trim() ?? "";
  const credentialEnv = rawEnv || (secretValue ? autoEnv : "");
  if (!label || !baseUrl || !defaultModel) {
    showToast(isEn() ? "Name, Base URL and Model are required" : "名称、端点地址和默认模型不能为空");
    return;
  }
  const payload: Record<string, unknown> = {
    id: rawId,
    label,
    category: "subscription",
    adapter,
    baseUrl,
    defaultModel,
    createOnly: true,
    ...(credentialEnv ? { credentialEnv } : { apiKeyRequired: false }),
    ...(secretValue ? { secretValue } : {}),
  };
  isMutatingVault = true;
  try {
    const res = await callHttpBroker<{ providerId?: string; state?: DashboardState }>("/api/provider", "POST", payload);
    if (!res.ok) {
      showToast(res.error || "保存中转失败，请检查唯一 ID 是否重复、地址（需 https:// 或本机回环）及变量名格式");
      return;
    }
    if (secretEl) secretEl.value = "";
    showRelayDrawer = false;
    if (res.data?.state?.config) mergeLiveEnvironmentState(res.data.state);
    if (res.data?.providerId) {
      newProviderId = res.data.providerId;
      newMemberName = label;
      newMemberModel = defaultModel;
    }
    showToast(t().relaySavedToast);
  } finally {
    isMutatingVault = false;
    if (!showRelayDrawer) render();
  }
}

async function handleDeleteCustomRelay(id: string) {
  isMutatingVault = true;
  render();
  try {
    const res = await callHttpBroker<{ state?: DashboardState }>("/api/provider", "DELETE", { id });
    if (!res.ok) {
      showToast(res.error || "移除自定义中转失败");
      return;
    }
    if (res.data?.state?.config) mergeLiveEnvironmentState(res.data.state);
    if (newProviderId === id && state?.providers[0]) {
      newProviderId = state.providers[0].id;
      newMemberName = isEn() ? state.providers[0].labelEn : state.providers[0].label;
      newMemberModel = state.providers[0].defaultModel;
    }
    showToast(t().relayRemovedToast);
  } finally {
    isMutatingVault = false;
    render();
  }
}

async function quickAddDiscoveredProvider(providerId: string, modelOverride?: string) {
  const spec = providerById(providerId);
  if (!spec) return;
  if (draftConfig.members.length >= 20) {
    showToast("最多支持 20 个 AI 成员");
    return;
  }
  const baseSlug = providerId.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
  const used = new Set(draftConfig.members.map((m) => m.id));
  let id = baseSlug;
  let idx = 1;
  while (used.has(id)) {
    idx++;
    id = `${baseSlug}-${idx}`;
  }
  draftConfig.members.push({
    id,
    name: isEn() ? spec.labelEn : spec.label,
    providerId: spec.id,
    model: modelOverride || spec.defaultModel,
    timeoutSec: 0,
    enabled: true,
    ...(spec.supportsEffort ? { effort: "high" } : {}),
  });
  await handleSaveConfig();
  void handleDiscoverSubscriptions(true);
}

function secretSourceBadge(envName: string | null | undefined): string {
  if (!envName || !state) return "";
  const src: SecretSource = state.env.secretSources?.[envName] ?? (state.env.detectedCredentials[envName] ? "env" : "none");
  if (src === "env") return `<span class="badge badge-ok mono">ENV ✓</span>`;
  if (src === "vault") return `<span class="badge badge-ok pill-vault">🔒 ${isEn() ? "Vault ✓" : "密钥仓 ✓"}</span>`;
  return `<span class="badge badge-warn">${isEn() ? "Key needed" : "待配凭据"}</span>`;
}

function renderCliLoginBanner(): string {
  if (!cliLoginState || cliLoginState.status === "idle") return "";
  const cls = cliLoginState.status === "succeeded" ? "ok" : cliLoginState.status === "failed" ? "err" : "";
  const authUrl = safeHttpsUrl(cliLoginState.verificationUrl);
  return `
    <div class="cli-login-banner ${cls}">
      <div class="row-inline">
        ${cliLoginState.status === "running" ? `<span class="spinner spinner-sm"></span>` : ""}
        <span>${esc(cliLoginState.message)}</span>
      </div>
      <div class="row-inline">
        ${authUrl ? `<a class="btn btn-sm btn-primary" data-open-url="${esc(authUrl)}" href="${esc(authUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${isEn() ? "Open Auth Page ↗" : "打开官方授权页 ↗"}</a>` : ""}
        ${cliLoginState.status !== "running" ? `<button class="btn btn-sm" id="btn-dismiss-login">×</button>` : ""}
      </div>
    </div>`;
}

function renderSubscriptionRadar(): string {
  const tr = t();
  const st = state!;
  const vaultLabel =
    st.env.vaultBackend === "windows-dpapi"
      ? (isEn() ? "Windows DPAPI Vault" : "Windows DPAPI 加密仓")
      : (isEn() ? "AES-256-GCM 0600 Vault" : "AES-256-GCM 0600 加密仓");

  const cliItems = discovery?.cliSubscriptions ?? [
    {
      providerId: "codex-cli",
      label: "Codex CLI (ChatGPT)",
      installed: Boolean(st.env.codexPath),
      loggedIn: st.env.codexLoggedIn,
      detectedPath: st.env.codexPath,
      loginCommand: "codex login",
      alreadyInMembers: st.config.members.some((m) => m.providerId === "codex-cli"),
    },
    {
      providerId: "claude-code",
      label: "Claude Code",
      installed: Boolean(st.env.claudePath),
      loggedIn: st.env.claudeLoggedIn,
      detectedPath: st.env.claudePath,
      loginCommand: "claude auth login",
      alreadyInMembers: st.config.members.some((m) => m.providerId === "claude-code" && !/^deepseek/i.test(m.model)),
    },
    {
      providerId: "gemini-cli",
      label: "Gemini CLI",
      installed: Boolean(st.env.geminiPath),
      loggedIn: st.env.geminiLoggedIn,
      detectedPath: st.env.geminiPath,
      loginCommand: "gemini",
      alreadyInMembers: st.config.members.some((m) => m.providerId === "gemini-cli"),
    },
  ];

  const localItems = discovery?.localServices ?? [];

  const cliCards = cliItems
    .map((c) => {
      const badge = c.installed && c.loggedIn
        ? `<span class="badge badge-ok">● ${esc(tr.ready)}</span>`
        : c.installed
          ? `<span class="badge badge-warn">◐ ${isEn() ? "Not signed in" : "已安装 · 未登录"}</span>`
          : `<span class="badge badge-err">○ ${isEn() ? "Not installed" : "未安装"}</span>`;

      let note = "";
      if (c.providerId === "claude-code" && c.installed && !c.loggedIn && st.env.claudeUsesDeepSeek) {
        note = isEn()
          ? "CLI detected (currently bridged to DeepSeek only, no official Claude login)."
          : "已检测到 claude.cmd（当前仅桥接 DeepSeek，未登录官方 Claude）。";
      } else if (c.providerId === "gemini-cli" && c.installed && !c.loggedIn) {
        note = isEn()
          ? "Run `gemini` (/auth) for Enterprise OAuth, or save GEMINI_API_KEY in Vault for personal accounts."
          : "终端运行 gemini（进界面输 /auth）登录；个人账号推荐直接配 GEMINI_API_KEY（已支持加密仓免重启）。";
      }

      const actions: string[] = [];
      if (c.alreadyInMembers) {
        actions.push(`<span class="badge badge-info">${esc(tr.alreadyAdded)}</span>`);
      } else if (c.installed && c.loggedIn) {
        actions.push(
          `<button class="btn btn-sm btn-primary" data-quick-add="${esc(c.providerId)}" ${isSaving ? "disabled" : ""}>${esc(tr.quickAddBtn)}</button>`,
        );
      }

      // 只要未登录（即使已在成员池中！），始终保留一键登录或领 Key 引导按钮
      if (!c.loggedIn) {
        const isThisRunning = cliLoginState?.status === "running" && cliLoginState.providerId === c.providerId;
        if (c.installed) {
          if (isHttpMode) {
            const loginLabel = isThisRunning
              ? tr.loggingInBtn
              : c.providerId === "gemini-cli"
                ? tr.oneClickLoginTerminalBtn
                : tr.oneClickLoginBtn;
            actions.push(
              `<button class="btn btn-sm btn-primary" data-cli-login="${esc(c.providerId)}" ${isStartingCliLogin || cliLoginState?.status === "running" ? "disabled" : ""}>🔑 ${esc(loginLabel)}</button>`,
            );
          } else {
            actions.push(
              `<button class="btn btn-sm btn-primary" data-open-vault-inline="1">🔑 ${esc(tr.openLoginWindowBtn)}</button>`,
            );
          }
        }
        if (c.providerId === "gemini-cli") {
          const geminiUrl = safeHttpsUrl(providerById("gemini-api")?.keyConsoleUrl);
          if (geminiUrl) {
            actions.push(
              `<a class="btn btn-sm" data-open-url="${esc(geminiUrl)}" href="${esc(geminiUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${isEn() ? "Get Free Key ↗" : "官网领免费 Key ↗"}</a>`,
            );
          }
          actions.push(
            `<button class="btn btn-sm" data-goto-provider="gemini-api">${isEn() ? "Paste Key" : "去填 GEMINI_API_KEY"}</button>`,
          );
        } else {
          actions.push(
            `<button class="btn btn-sm" data-copy-cmd="${esc(c.loginCommand)}">${esc(tr.copyLoginBtn)}</button>`,
          );
        }
      }

      return `
        <div class="sub-item">
          <div class="sub-item-top">
            <strong>${esc(c.label)}</strong>
            ${badge}
          </div>
          ${note ? `<div class="muted sub-note">${esc(note)}</div>` : ""}
          <div class="sub-item-actions">${actions.join("")}</div>
        </div>`;
    })
    .join("");

  const localCards = localItems
    .filter((l) => l.reachable)
    .map((l) => {
      const firstModel = l.models[0];
      const action = l.alreadyInMembers
        ? `<span class="badge badge-info">${esc(tr.alreadyAdded)}</span>`
        : `<button class="btn btn-sm btn-primary" data-quick-add="${esc(l.providerId)}" data-quick-model="${esc(firstModel ?? "")}" ${isSaving ? "disabled" : ""}>${esc(tr.quickAddBtn)}</button>`;
      return `
        <div class="sub-item">
          <div class="sub-item-top">
            <strong>${esc(l.label)}</strong>
            <span class="badge badge-ok">● ${l.models.length} ${isEn() ? "models" : "个本地模型"}</span>
          </div>
          <div class="sub-item-actions">
            ${action}
            ${firstModel ? `<span class="mono muted">${esc(firstModel)}</span>` : ""}
          </div>
        </div>`;
    })
    .join("");

  const rightBtns = !isHttpMode
    ? `<button class="btn btn-sm btn-primary" id="btn-open-vault">${esc(tr.openVaultBtn)}</button>`
    : `<button class="btn btn-sm" data-copy-cmd="node scripts/add-subscription.mjs">${esc(tr.copyWizardBtn)}</button>`;

  return `
    <div class="sub-radar">
      <div class="card-title-row mb-4">
        <div class="row-inline">
          <div class="section-title m-0">⚡ ${esc(tr.subRadarTitle)}</div>
          <span class="badge pill-vault">🔒 ${esc(vaultLabel)}</span>
        </div>
        <div class="row-inline">
          ${rightBtns}
          <button class="btn btn-sm" id="btn-scan-subs" ${isScanningSubs ? "disabled" : ""}>
            ${esc(isScanningSubs ? tr.scanningSubs : tr.scanSubs)}
          </button>
        </div>
      </div>
      <div class="sub-radar-grid">
        ${cliCards}
        ${localCards}
      </div>
      <div id="cli-login-banner-slot">${renderCliLoginBanner()}</div>
    </div>`;
}

function renderOverview(): string {
  const tr = t();
  const st = state!;
  const roles = st.env.roles;

  const roleCards: Array<{ id: RoleId; dot: string; name: string; desc: string }> = [
    { id: "advisor", dot: "dot-ds", name: tr.advisorName, desc: tr.advisorDesc },
    { id: "worker", dot: "dot-gpt", name: tr.workerName, desc: tr.workerDesc },
    { id: "reviewer", dot: "dot-rev", name: tr.reviewerName, desc: tr.reviewerDesc },
  ];

  const presetsHtml = st.presets
    .map(
      (p) => `
      <div class="preset-card">
        <div>
          <strong>${esc(isEn() ? p.titleEn : p.title)}</strong>
          <p>${esc(isEn() ? p.descriptionEn : p.description)}</p>
        </div>
        <button class="btn btn-sm ${pendingPresetId === p.id ? "btn-primary" : ""}" data-preset="${esc(p.id)}" ${isSaving ? "disabled" : ""}>
          ${esc(pendingPresetId === p.id ? tr.confirmPreset : tr.applyPreset)}
        </button>
      </div>`,
    )
    .join("");

  const healthHtml = st.lastHealthCheck
    ? st.lastHealthCheck.items
        .map(
          (item) => `
      <div class="health-row">
        <div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${esc(item.name)}</strong>
            <span class="badge ${item.ok ? "badge-ok" : "badge-err"}">${item.ok ? "PASS" : "FAIL"}</span>
            <span class="muted mono">${esc(item.providerId)} · ${esc(item.model)}</span>
          </div>
          <div style="margin-top:4px;color:var(--fg-2);font-size:12.5px;">${esc(item.message)}</div>
          ${item.fixHint ? `<div class="hint-box">${esc(item.fixHint)}</div>` : ""}
        </div>
        <span class="mono muted">${esc(formatDuration(item.latencyMs))}</span>
      </div>`,
        )
        .join("")
    : `<div class="muted">${esc(tr.healthEmpty)}</div>`;

  const quickBar = canSendMessage
    ? `
    <div class="card" style="margin-top:12px;">
      <div class="section-title">${esc(tr.quickActionsTitle)}</div>
      <div class="quick-bar">
        <button class="btn" data-quick="plan">${esc(tr.quickPlan)}</button>
        <button class="btn" data-quick="worker">${esc(tr.quickWorker)}</button>
        <button class="btn" data-quick="review">${esc(tr.quickReview)}</button>
      </div>
    </div>`
    : "";

  const envNotice =
    st.envOverrides.length > 0
      ? `<div class="info-banner">当前生效中的环境变量覆盖：${esc(st.envOverrides.join("、"))}（不会在保存时被写死进磁盘）</div>`
      : "";

  return `
    ${envNotice}
    ${renderSubscriptionRadar()}
    <div class="section-title">${esc(tr.presetsTitle)}</div>
    <div class="grid-4">${presetsHtml}</div>

    <div class="section-title">${esc(tr.rolesOverview)}</div>
    <div class="grid-4">
      <div class="card">
        <div class="card-title-row">
          <div class="role-title"><span class="dot dot-gemini"></span>Antigravity</div>
          <span class="badge badge-info">● ${esc(tr.alwaysOn)}</span>
        </div>
        <div class="muted" style="margin-bottom:8px;">项目总管 · 前端视觉 · 验收汇报</div>
        <div class="meta-list">
          <div class="meta-row"><span>宿主</span><span class="mono">Host Agent</span></div>
          <div class="meta-row"><span>成员数</span><span>${st.config.members.length} 个 AI</span></div>
        </div>
      </div>
      ${roleCards
        .map((rc) => {
          const rs = roles[rc.id];
          return `
        <div class="card">
          <div class="card-title-row">
            <div class="role-title"><span class="dot ${rc.dot}"></span>${esc(rc.name)}</div>
            ${statusBadge(rs.status)}
          </div>
          <div class="muted" style="margin-bottom:8px;">${esc(rc.desc)}</div>
          <div class="meta-list">
            <div class="meta-row"><span>主力</span><strong>${esc(rs.activeMemberName ?? "未配置")}</strong></div>
            <div class="meta-row"><span>模型</span><span class="mono">${esc(rs.activeModel ?? "-")}</span></div>
            <div class="meta-row"><span>能力</span>${capabilityBadge(rs.capabilityMode)}</div>
            <div class="meta-row"><span>兜底链</span><span class="mono">${esc(rs.candidates.join(" → ") || "-")}</span></div>
          </div>
        </div>`;
        })
        .join("")}
    </div>

    <div class="card">
      <div class="card-title-row">
        <div class="section-title" style="margin:0;">${esc(tr.healthTitle)}</div>
        ${st.lastHealthCheck ? `<span class="muted">${esc(formatTime(st.lastHealthCheck.checkedAt))}</span>` : ""}
      </div>
      ${healthHtml}
    </div>

    ${quickBar}
  `;
}

function renderMembers(): string {
  const tr = t();
  const st = state!;
  const selectedSpec = providerById(newProviderId) ?? st.providers[0];
  const categoryLabels: Record<string, string> = {
    cli: isEn() ? "CLI Subscription" : "CLI 会员订阅",
    subscription: isEn() ? "Coding Plan" : "编程包月套餐",
    "cloud-cn": isEn() ? "China Cloud" : "国产云端",
    "cloud-global": isEn() ? "Global Cloud" : "国际云端",
    local: isEn() ? "Local Free" : "本机免费",
    manual: isEn() ? "Manual" : "零费用兜底",
  };

  const subProviders = st.providers.filter((p) => p.category === "cli" || p.category === "subscription" || p.source === "local");
  const cloudProviders = st.providers.filter((p) => p.source !== "local" && (p.category === "cloud-cn" || p.category === "cloud-global"));
  const localProviders = st.providers.filter((p) => p.source !== "local" && (p.category === "local" || p.category === "manual"));

  const renderChip = (p: ProviderSpec) => {
    const cliReady =
      (p.id === "codex-cli" && Boolean(st.env.codexPath) && st.env.codexLoggedIn) ||
      (p.id === "claude-code" && Boolean(st.env.claudePath) && st.env.claudeLoggedIn) ||
      (p.id === "gemini-cli" && Boolean(st.env.geminiPath) && st.env.geminiLoggedIn);
    const badge = p.credentialEnv
      ? secretSourceBadge(p.credentialEnv)
      : cliReady
        ? `<span class="badge badge-ok">CLI ✓</span>`
        : p.badge
          ? `<span class="badge badge-info">${esc(p.badge)}</span>`
          : "";
    return `
      <button class="provider-chip ${p.id === selectedSpec.id ? "active" : ""}" data-pick-provider="${esc(p.id)}">
        <div class="p-top">
          <span class="p-name">${esc(isEn() ? p.labelEn : p.label)}</span>
          ${badge}
        </div>
        <span class="p-sub">${esc(p.source === "local" ? (isEn() ? "Custom Relay" : "自定义中转") : (categoryLabels[p.category] ?? p.category))}${p.credentialEnv ? ` · ${esc(p.credentialEnv)}` : ""}</span>
      </button>`;
  };

  const renderSelectedCredentialBox = () => {
    const consoleUrl = safeHttpsUrl(selectedSpec.keyConsoleUrl);
    if (!selectedSpec.credentialEnv) {
      if (selectedSpec.loginCommand) {
        const isCliId = selectedSpec.id === "codex-cli" || selectedSpec.id === "claude-code" || selectedSpec.id === "gemini-cli";
        return `
          <div class="vault-bar">
            <div class="vault-inline-row" style="justify-content:space-between;">
              <span class="muted">${isEn() ? "Uses official CLI subscription login — no API key needed:" : "直接使用官方 CLI 会员登录态，无需 API Key："} <code class="mono">${esc(selectedSpec.loginCommand)}</code></span>
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                ${isCliId && isHttpMode ? `<button class="btn btn-sm btn-primary" data-cli-login="${esc(selectedSpec.id)}" ${isStartingCliLogin || cliLoginState?.status === "running" ? "disabled" : ""}>🔑 ${esc(selectedSpec.id === "gemini-cli" ? tr.oneClickLoginTerminalBtn : tr.oneClickLoginBtn)}</button>` : ""}
                ${!isHttpMode ? `<button class="btn btn-sm btn-primary" data-open-vault-inline="1">🔑 ${esc(tr.openLoginWindowBtn)}</button>` : ""}
                ${consoleUrl ? `<a class="btn btn-sm" data-open-url="${esc(consoleUrl)}" href="${esc(consoleUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(tr.getKeyBtn)}</a>` : ""}
                <button class="btn btn-sm" data-copy-cmd="${esc(selectedSpec.loginCommand)}">${esc(tr.copyLoginBtn)}</button>
              </div>
            </div>
          </div>`;
      }
      return "";
    }
    const envName = selectedSpec.credentialEnv;
    const src: SecretSource = st.env.secretSources?.[envName] ?? (st.env.detectedCredentials[envName] ? "env" : "none");
    const step1Btn = consoleUrl
      ? `<a class="btn btn-sm" data-open-url="${esc(consoleUrl)}" href="${esc(consoleUrl)}" target="_blank" rel="noopener noreferrer">🔗 ${esc(tr.getKeyBtn)}</a>`
      : "";
    if (isHttpMode) {
      return `
        <div class="vault-bar">
          <div class="vault-inline-row" style="justify-content:space-between;">
            <span class="muted"><strong>${esc(envName)}</strong> ${secretSourceBadge(envName)}${selectedSpec.baseUrl ? ` · <span class="mono">${esc(selectedSpec.baseUrl)}</span>` : ""}</span>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              ${step1Btn}
              ${src === "vault" ? `<button class="btn btn-sm btn-danger" data-del-vault="${esc(envName)}" ${isMutatingVault ? "disabled" : ""}>${esc(tr.clearVaultBtn)}</button>` : ""}
            </div>
          </div>
          <div class="vault-inline-row">
            <span class="step-badge">2</span>
            <input id="vault-key-input" class="input mono" type="password" autocomplete="off" placeholder="${esc(isEn() ? `Paste ${envName} here (stored encrypted, active immediately)` : `把领到的 ${envName} 粘贴到这里（加密存入本机密钥仓，免重启立即生效）`)}" />
            <button class="btn btn-primary btn-sm" id="btn-save-vault" data-vault-env="${esc(envName)}" ${isMutatingVault ? "disabled" : ""}>🔒 ${esc(tr.saveVaultBtn)}</button>
          </div>
        </div>`;
    }
    return `
      <div class="vault-bar">
        <div class="vault-inline-row" style="justify-content:space-between;">
          <span class="muted"><strong>${esc(envName)}</strong> ${secretSourceBadge(envName)} · ${isEn() ? "Get your key on the official site, then save it in the local authenticated vault window:" : "两步免重启配置：先去官网领 Key，再点右侧打开本机安全录入窗口直接粘贴："}</span>
          <div style="display:flex;gap:6px;flex-wrap:wrap;">
            ${step1Btn}
            <button class="btn btn-sm btn-primary" id="btn-open-vault-members">${esc(tr.openVaultBtn)}</button>
            <button class="btn btn-sm" data-copy-cmd="node scripts/add-subscription.mjs">${esc(tr.copyWizardBtn)}</button>
          </div>
        </div>
      </div>`;
  };

  const relayDrawerHtml = showRelayDrawer
    ? isHttpMode
      ? `
        <div class="relay-drawer">
          <div class="card-title-row" style="margin-bottom:8px;">
            <strong>${isEn() ? "Add Custom Subscription / Coding Plan Relay" : "添加自定义订阅 / Coding Plan / 中转站（写入本机 providers.local.json + 加密密钥仓）"}</strong>
            <button class="btn btn-sm" id="btn-close-relay">×</button>
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="relay-label">${isEn() ? "Display Name" : "订阅名称"}</label>
              <input id="relay-label" class="input" placeholder="${isEn() ? "e.g. My Coding Plan" : "例如：我的 Coding 中转"}" />
            </div>
            <div class="field">
              <label for="relay-id">${isEn() ? "ID (optional)" : "唯一 ID（可留空自动生成）"}</label>
              <input id="relay-id" class="input mono" placeholder="my-coding-plan" />
            </div>
            <div class="field">
              <label for="relay-adapter">${isEn() ? "Protocol" : "接口协议"}</label>
              <select id="relay-adapter" class="select">
                <option value="openai-chat">OpenAI 兼容 (/chat/completions)</option>
                <option value="anthropic-messages">Anthropic 兼容 (/v1/messages)</option>
              </select>
            </div>
            <div class="field">
              <label for="relay-url">Base URL（https:// 或 127.0.0.1）</label>
              <input id="relay-url" class="input mono" placeholder="https://api.example.com/v1" />
            </div>
            <div class="field">
              <label for="relay-model">${isEn() ? "Default Model" : "默认模型名"}</label>
              <input id="relay-model" class="input mono" placeholder="qwen3-coder-plus" />
            </div>
            <div class="field">
              <label for="relay-env">${isEn() ? "Credential Env Name (auto M3T_RELAY_* if empty)" : "凭据变量名（留空自动生成独立 M3T_RELAY_*）"}</label>
              <input id="relay-env" class="input mono" placeholder="M3T_RELAY_MY_SUB_API_KEY" />
            </div>
          </div>
          <div class="vault-inline-row" style="margin-top:10px;">
            <input id="relay-secret" class="input mono" type="password" autocomplete="off" placeholder="${esc(isEn() ? "Optional: paste subscription key (stored in encrypted vault, never in JSON)" : "可选：直接粘贴订阅密钥（仅存加密密钥仓，绝不写进 JSON）")}" />
            <button class="btn btn-primary" id="btn-save-relay" ${isMutatingVault ? "disabled" : ""}>${esc(tr.saveRelayBtn)}</button>
          </div>
        </div>`
      : `
        <div class="relay-drawer">
          <div class="vault-inline-row" style="justify-content:space-between;">
            <span class="muted">${isEn() ? "To protect against MCP endpoint tampering, custom relays are saved in the local authenticated browser window or CLI wizard." : "为防止 MCP 工具篡改服务地址，自定义订阅中转请通过本机安全录入窗口或终端向导添加："}</span>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button class="btn btn-sm btn-primary" id="btn-open-vault-relay">${esc(tr.openVaultBtn)}</button>
              <button class="btn btn-sm" data-copy-cmd="node scripts/add-subscription.mjs">${esc(tr.copyWizardBtn)}</button>
            </div>
          </div>
        </div>`
    : "";

  const memberCards = draftConfig.members
    .map((m, idx) => {
      const spec = providerById(m.providerId);
      const probe = memberProbeById(m.id);
      const liveTest = memberProbeResults[m.id];
      const suggestions = Array.from(
        new Set([
          m.model,
          ...(spec?.modelSuggestions ?? []),
          ...(m.providerId === "codex-cli" ? st.env.codexCachedModels : []),
        ]),
      );
      const effortSelect = spec?.supportsEffort
        ? `
        <div class="field">
          <label>${esc(tr.effortLabel)}</label>
          <select class="select" data-m-id="${esc(m.id)}" data-m-field="effort">
            ${EFFORT_LEVELS.map((lv) => `<option value="${lv}" ${lv === (m.effort ?? "high") ? "selected" : ""}>${lv}</option>`).join("")}
          </select>
        </div>`
        : "";

      return `
      <div class="member-card ${m.enabled ? "" : "disabled"}">
        <div class="card-title-row">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <strong>${esc(m.name)}</strong>
            <span class="badge badge-info mono">${esc(m.id)}</span>
            <span class="muted">${esc(spec ? (isEn() ? spec.labelEn : spec.label) : m.providerId)}</span>
            ${probe ? statusBadge(probe.status) : ""}
            ${probe?.credentialEnv ? secretSourceBadge(probe.credentialEnv) : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <label style="display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
              <input type="checkbox" data-m-id="${esc(m.id)}" data-m-field="enabled" ${m.enabled ? "checked" : ""} /> 启用
            </label>
            <button class="btn btn-sm" data-probe-member="${esc(m.id)}" ${probingMemberId === m.id ? "disabled" : ""}>
              ${esc(probingMemberId === m.id ? tr.testingOne : tr.testOne)}
            </button>
            <button class="btn btn-sm btn-danger" data-del-member="${esc(m.id)}">${esc(tr.deleteMember)}</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>${esc(tr.memberNameLabel)}</label>
            <input class="input" data-m-id="${esc(m.id)}" data-m-field="name" value="${esc(m.name)}" />
          </div>
          <div class="field">
            <label>${esc(tr.modelLabel)}</label>
            <input class="input mono" list="mlist-${idx}" data-m-id="${esc(m.id)}" data-m-field="model" value="${esc(m.model)}" />
            <datalist id="mlist-${idx}">
              ${suggestions.map((s) => `<option value="${esc(s)}"></option>`).join("")}
            </datalist>
          </div>
          ${effortSelect}
          <div class="field">
            <label>${esc(tr.timeoutLabel)}</label>
            <input class="input" type="number" min="0" step="60" data-m-id="${esc(m.id)}" data-m-field="timeoutSec" value="${esc(m.timeoutSec)}" />
          </div>
        </div>
        ${liveTest ? `<div class="muted" style="margin-top:6px;">实测：<strong>${liveTest.ok ? "PASS" : "FAIL"}</strong> · ${esc(liveTest.message)}（${esc(formatDuration(liveTest.latencyMs))}）</div>` : ""}
        ${probe?.fixHint ? `<div class="hint-box">${esc(probe.fixHint)}</div>` : ""}
      </div>`;
    })
    .join("");

  return `
    <div class="info-banner">${esc(tr.keysSafety)}</div>

    <div class="card" style="margin-bottom:14px;">
      <div class="card-title-row" style="margin-bottom:6px;">
        <div class="section-title" style="margin:0;">${esc(tr.addMemberTitle)}</div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          ${selectedSpec.source === "local" && isHttpMode ? `<button class="btn btn-sm btn-danger" data-del-relay="${esc(selectedSpec.id)}" ${isMutatingVault ? "disabled" : ""}>${isEn() ? "Delete Custom Relay" : "删除该自定义中转"}</button>` : ""}
          <button class="btn btn-sm" id="btn-toggle-relay">${esc(tr.addRelayTitle)}</button>
        </div>
      </div>

      <div class="group-heading">⭐ ${esc(tr.groupSubs)}</div>
      <div class="provider-grid">${subProviders.map(renderChip).join("")}</div>

      <div class="group-heading">☁️ ${esc(tr.groupCloud)}</div>
      <div class="provider-grid">${cloudProviders.map(renderChip).join("")}</div>

      <div class="group-heading">💻 ${esc(tr.groupLocal)}</div>
      <div class="provider-grid">${localProviders.map(renderChip).join("")}</div>

      ${renderSelectedCredentialBox()}
      <div id="cli-login-banner-slot">${renderCliLoginBanner()}</div>
      ${relayDrawerHtml}

      <div class="form-grid" style="margin-top:12px;">
        <div class="field">
          <label for="new-m-name">${esc(tr.memberNameLabel)}</label>
          <input id="new-m-name" class="input" value="${esc(newMemberName)}" />
        </div>
        <div class="field">
          <label for="new-m-model">${esc(tr.modelLabel)}</label>
          <input id="new-m-model" class="input mono" list="new-m-suggestions" value="${esc(newMemberModel)}" />
          <datalist id="new-m-suggestions">
            ${selectedSpec.modelSuggestions.map((s) => `<option value="${esc(s)}"></option>`).join("")}
          </datalist>
        </div>
        ${
          selectedSpec.supportsEffort
            ? `<div class="field">
                <label for="new-m-effort">${esc(tr.effortLabel)}</label>
                <select id="new-m-effort" class="select">
                  ${EFFORT_LEVELS.map((lv) => `<option value="${lv}" ${lv === newMemberEffort ? "selected" : ""}>${lv}</option>`).join("")}
                </select>
              </div>`
            : ""
        }
        <div class="field" style="justify-content:flex-end;">
          <button class="btn btn-primary" id="btn-add-member">+ ${esc(tr.addMemberBtn)}</button>
        </div>
      </div>
    </div>

    ${memberCards}

    <div class="card">
      <div class="form-actions" style="margin-top:0;padding-top:0;border-top:none;">
        <span class="muted">本机自定义端点（高级）：<span class="mono">${esc(st.env.localProvidersPath)}</span></span>
        <button class="btn btn-primary" id="btn-save-members" ${isSaving || !hasUnsavedChanges() ? "disabled" : ""}>
          ${esc(isSaving ? tr.saving : tr.save)}
        </button>
      </div>
    </div>
  `;
}

function renderRolesAndSecurity(): string {
  const tr = t();
  const st = state!;
  const roleDefs: Array<{ id: RoleId; title: string; hint: string }> = [
    { id: "advisor", title: `${tr.advisorName} (advisor)`, hint: tr.advisorDesc },
    { id: "worker", title: `${tr.workerName} (worker)`, hint: tr.workerDesc },
    { id: "reviewer", title: `${tr.reviewerName} (reviewer)`, hint: tr.reviewerDesc },
  ];

  const memberMap = new Map(draftConfig.members.map((m) => [m.id, m]));

  const roleCards = roleDefs
    .map((rd) => {
      const binding = draftConfig.roles[rd.id];
      const availableToAdd = draftConfig.members.filter((m) => !binding.candidates.includes(m.id));
      const chainHtml =
        binding.candidates.length === 0
          ? `<div class="muted" style="margin-bottom:8px;">当前未分配任何成员</div>`
          : `<div class="chain-list">${binding.candidates
              .map((mid, idx) => {
                const m = memberMap.get(mid);
                const spec = m ? providerById(m.providerId) : undefined;
                return `
              <div class="chain-row">
                <div class="chain-left">
                  <span class="badge ${idx === 0 ? "badge-ok" : "badge-info"}">${idx === 0 ? "主力" : `备选 ${idx}`}</span>
                  <strong>${esc(m?.name ?? mid)}</strong>
                  <span class="mono muted">${esc(m?.model ?? "")}</span>
                  ${spec ? `<span class="muted">(${esc(spec.adapter)})</span>` : ""}
                </div>
                <div class="chain-actions">
                  <button class="btn btn-sm" data-move="${rd.id}:${idx}:-1" ${idx === 0 ? "disabled" : ""}>↑</button>
                  <button class="btn btn-sm" data-move="${rd.id}:${idx}:1" ${idx === binding.candidates.length - 1 ? "disabled" : ""}>↓</button>
                  <button class="btn btn-sm btn-danger" data-rm-cand="${rd.id}:${idx}">×</button>
                </div>
              </div>`;
              })
              .join("")}</div>`;

      const reviewerExtra =
        rd.id === "reviewer"
          ? `
        <div class="form-grid" style="margin-top:10px;padding-top:10px;border-top:1px solid var(--bd-2);">
          <div class="field">
            <label for="rev-deep-effort">高危审查深度（--deep）</label>
            <select id="rev-deep-effort" class="select">
              ${EFFORT_LEVELS.map((lv) => `<option value="${lv}" ${lv === (binding.deepReviewEffort ?? "ultra") ? "selected" : ""}>${lv}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label for="rev-max-rounds">最大审查轮次（防死循环）</label>
            <input id="rev-max-rounds" type="number" min="1" max="5" class="input" value="${esc(binding.maxReviewRounds ?? 2)}" />
          </div>
        </div>`
          : "";

      return `
      <div class="card" style="margin-bottom:12px;">
        <div class="card-title-row">
          <div>
            <div class="section-title" style="margin:0;">${esc(rd.title)}</div>
            <div class="muted">${esc(rd.hint)}</div>
          </div>
        </div>
        ${chainHtml}
        ${
          availableToAdd.length > 0
            ? `<div style="display:flex;gap:8px;align-items:center;">
                <select class="select" id="add-cand-sel-${rd.id}" style="max-width:320px;">
                  ${availableToAdd.map((m) => `<option value="${esc(m.id)}">${esc(m.name)} (${esc(m.model)})</option>`).join("")}
                </select>
                <button class="btn btn-sm" data-add-cand="${rd.id}">+ ${esc(tr.addCandidate)}</button>
              </div>`
            : ""
        }
        ${reviewerExtra}
      </div>`;
    })
    .join("");

  return `
    <div class="section-title">${esc(tr.rolesRoutingTitle)}</div>
    ${roleCards}

    <div class="card">
      <div class="section-title">${esc(tr.secUiTitle)}</div>
      <div class="toggle-row">
        <label for="sec-redact">${esc(tr.redactLabel)}</label>
        <input id="sec-redact" type="checkbox" ${draftConfig.security.redactSecrets ? "checked" : ""} />
      </div>
      <div class="form-grid" style="margin-top:8px;">
        <div class="field">
          <label for="ui-locale">${esc(tr.langLabel)}</label>
          <select id="ui-locale" class="select">
            <option value="zh-CN" ${draftConfig.ui.locale === "zh-CN" ? "selected" : ""}>简体中文</option>
            <option value="en" ${draftConfig.ui.locale === "en" ? "selected" : ""}>English</option>
          </select>
        </div>
      </div>
      <div class="form-actions">
        <span class="muted">配置文件：<span class="mono">${esc(st.env.configPath)}</span></span>
        <button class="btn btn-primary" id="btn-save-roles" ${isSaving || !hasUnsavedChanges() ? "disabled" : ""}>
          ${esc(isSaving ? tr.saving : tr.save)}
        </button>
      </div>
    </div>
  `;
}

function renderHistory(): string {
  const tr = t();
  const runs = (state?.recentRuns ?? []).filter((r) => {
    if (historyFilter === "all") return true;
    if (r.roleId) return r.roleId === historyFilter;
    if (historyFilter === "advisor") return r.kind === "advisor" || r.kind === "deepseek_ask";
    if (historyFilter === "worker") return r.kind === "worker" || r.kind === "gpt_worker";
    return r.kind === "reviewer" || r.kind === "gpt_review";
  });

  const listHtml =
    runs.length === 0
      ? `<div class="empty-state">${esc(tr.noHistory)}</div>`
      : `<div class="run-list">${runs
          .map(
            (r) => `
          <div class="run-item ${selectedRunId === r.id ? "selected" : ""}" data-run-id="${esc(r.id)}">
            <div class="run-top">
              <div class="run-tags">
                <span class="badge badge-info">${esc(r.roleLabel)}</span>
                ${runStatusBadge(r.status, r.verdict)}
                ${r.capabilityMode ? capabilityBadge(r.capabilityMode) : ""}
                <span class="mono muted">${esc(r.model)}${r.effort ? ` · ${esc(r.effort)}` : ""}</span>
                ${r.round ? `<span class="muted">第 ${esc(r.round)} 轮</span>` : ""}
              </div>
              <span class="muted mono">${esc(formatTime(r.ts))} · ${esc(formatDuration(r.durationMs))}</span>
            </div>
            <div class="run-summary">${esc(r.summary || "（无摘要）")}</div>
          </div>`,
          )
          .join("")}</div>`;

  let detailHtml = "";
  if (selectedRunId) {
    if (!selectedRunDetail) {
      detailHtml = `<div class="detail-panel"><div class="muted">正在加载运行详情…</div></div>`;
    } else {
      const d = selectedRunDetail;
      const heading = state?.config.security.redactSecrets ? tr.detailTitle : tr.detailTitleOff;
      detailHtml = `
        <div class="detail-panel">
          <div class="card-title-row">
            <div class="section-title" style="margin:0;">${esc(heading)} · ${esc(d.roleLabel)}</div>
            <div style="display:flex;gap:8px;align-items:center;">
              ${d.sessionId ? `<button class="btn btn-sm" id="btn-copy-session" data-session="${esc(d.sessionId)}">${esc(tr.copySession)}</button>` : ""}
              <button class="btn btn-sm" id="btn-close-detail">关闭</button>
            </div>
          </div>
          <div class="meta-list" style="margin-bottom:8px;">
            <div class="meta-row"><span>成员 / 模型</span><span class="mono">${esc(d.memberId ?? d.provider)} · ${esc(d.model)}</span></div>
            ${d.workdir ? `<div class="meta-row"><span>工作目录</span><span class="mono">${esc(d.workdir)}</span></div>` : ""}
            ${d.fallbackAttempts?.length ? `<div class="meta-row"><span>降级记录</span><span class="mono">${esc(d.fallbackAttempts.join(" | "))}</span></div>` : ""}
            ${d.sessionId ? `<div class="meta-row"><span>SESSION_ID</span><span class="mono">${esc(d.sessionId)}</span></div>` : ""}
          </div>
          <pre class="code-block">${esc(d.fullOutput || d.summary)}</pre>
        </div>`;
    }
  }

  return `
    <div class="filter-bar">
      <div class="filter-pills">
        <button class="btn btn-sm ${historyFilter === "all" ? "btn-primary" : ""}" data-filter="all">${esc(tr.allRuns)}</button>
        <button class="btn btn-sm ${historyFilter === "advisor" ? "btn-primary" : ""}" data-filter="advisor">${esc(tr.filterAdvisor)}</button>
        <button class="btn btn-sm ${historyFilter === "worker" ? "btn-primary" : ""}" data-filter="worker">${esc(tr.filterWorker)}</button>
        <button class="btn btn-sm ${historyFilter === "reviewer" ? "btn-primary" : ""}" data-filter="reviewer">${esc(tr.filterReviewer)}</button>
      </div>
      <div style="display:flex;gap:8px;">
        <button class="btn btn-sm" id="btn-refresh-history">${esc(tr.refresh)}</button>
        <button class="btn btn-sm btn-danger" id="btn-clear-history">${esc(confirmClearPending ? tr.confirmClear : tr.clearHistory)}</button>
      </div>
    </div>
    ${listHtml}
    ${detailHtml}
  `;
}

function renderGuide(): string {
  const tr = t();
  const st = state!;
  const activeCreds = new Map<string, { set: boolean; providers: string[] }>();
  for (const m of st.config.members.filter((x) => x.enabled)) {
    const spec = providerById(m.providerId);
    if (spec?.credentialEnv) {
      const entry = activeCreds.get(spec.credentialEnv) ?? {
        set: Boolean(st.env.detectedCredentials[spec.credentialEnv]),
        providers: [],
      };
      entry.providers.push(isEn() ? spec.labelEn : spec.label);
      activeCreds.set(spec.credentialEnv, entry);
    }
  }

  const credBlocks = Array.from(activeCreds.entries())
    .map(
      ([envName, info], idx) => `
      <div class="step-item">
        <div class="step-num ${info.set ? "done" : ""}">${info.set ? "✓" : idx + 2}</div>
        <div>
          <strong>${esc(envName)}（${esc(info.providers.join(" / "))}）</strong>
          <div class="muted">${info.set ? "已检测到该环境变量" : "尚未设置，可按你的系统执行下方命令后重启 Antigravity："}</div>
          ${
            info.set
              ? ""
              : `<pre class="code-block"># macOS / Linux
export ${esc(envName)}="your-api-key"

# Windows PowerShell（永久生效）
[Environment]::SetEnvironmentVariable("${esc(envName)}", "your-api-key", "User")</pre>`
          }
        </div>
      </div>`,
    )
    .join("");

  return `
    <div class="card">
      <div class="section-title">${esc(tr.guideTitle)}</div>
      <div class="step-item">
        <div class="step-num done">1</div>
        <div style="flex:1;">
          <strong>最推荐：一键订阅接入向导（免配环境变量、免重启立即生效）</strong>
          <div class="muted">支持 ChatGPT/Codex、Claude、Gemini CLI 订阅扫描，以及智谱 / 阿里云百炼 / 火山方舟 / Kimi Coding Plan 与自定义订阅中转安全加密保存。</div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;">
            ${!isHttpMode ? `<button class="btn btn-sm btn-primary" id="btn-open-vault-guide">${esc(tr.openVaultBtn)}</button>` : ""}
            <button class="btn btn-sm" data-copy-cmd="node scripts/add-subscription.mjs">${esc(tr.copyWizardBtn)}: node scripts/add-subscription.mjs</button>
          </div>
        </div>
      </div>
      <div class="step-item">
        <div class="step-num done">✓</div>
        <div>
          <strong>2. 运行环境与密钥仓就绪（${esc(st.env.platform)} · Node ${esc(st.env.nodeVersion)} · ${esc(st.env.vaultBackend)}）</strong>
          <div class="muted">本插件内置 20 个海内外订阅套餐、CLI 订阅与云端/本地模型预设，可自由在「AI 成员池」里增删组合。</div>
        </div>
      </div>
      ${credBlocks}
      <div class="step-item">
        <div class="step-num">★</div>
        <div>
          <strong>高级：接入自定义私有 API 中转站（providers.local.json）</strong>
          <div class="muted">为防 MCP 工具篡改服务地址导致密钥泄露，自定义端点仅支持人工登记在 <code class="mono">${esc(st.env.localProvidersPath)}</code> 中，保存后点右上角「刷新」即可在成员池中选用。</div>
          <pre class="code-block">[
  {
    "id": "my-proxy",
    "label": "我的自定义中转",
    "labelEn": "My Custom Gateway",
    "category": "cloud-global",
    "adapter": "openai-chat",
    "baseUrl": "https://api.example.com/v1",
    "credentialEnv": "MY_PROXY_API_KEY",
    "defaultModel": "gpt-4.1",
    "modelSuggestions": ["gpt-4.1", "claude-sonnet-4-5"],
    "capabilities": ["chat", "review"]
  }
]</pre>
        </div>
      </div>
    </div>
  `;
}

function bindEvents() {
  document.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.dataset.tab as TabId;
      confirmClearPending = false;
      pendingPresetId = null;
      render();
    };
  });

  const refreshBtn = document.getElementById("btn-refresh");
  if (refreshBtn) refreshBtn.onclick = () => void fetchState();

  const healthBtn = document.getElementById("btn-health");
  if (healthBtn) healthBtn.onclick = () => void handleRunHealthCheck();

  document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((btn) => {
    btn.onclick = () => {
      const pid = btn.dataset.preset as TeamPresetId;
      if (pid) void handleApplyPreset(pid);
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-quick]").forEach((btn) => {
    btn.onclick = () => {
      const kind = btn.dataset.quick;
      if (kind === "plan") void sendQuickPrompt("请按多模型协同流程，调用 ask_advisor 让军师背靠背独立出一份方案，核实合并后给我拍板。");
      else if (kind === "worker") void sendQuickPrompt("请把当前接口定好的独立模块通过 delegate_work 派给执行员实现，交回后由你验收并跑测试。");
      else if (kind === "review") void sendQuickPrompt("准备提交了，请调用 review_changes 让审查员对当前仓库的改动做一次分级代码审查。");
    };
  });

  // Add member picker
  document.querySelectorAll<HTMLButtonElement>("[data-pick-provider]").forEach((btn) => {
    btn.onclick = () => {
      const pid = btn.dataset.pickProvider;
      if (!pid) return;
      newProviderId = pid;
      const spec = providerById(pid);
      if (spec) {
        newMemberName = isEn() ? spec.labelEn : spec.label;
        newMemberModel = spec.defaultModel;
      }
      render();
    };
  });

  const bindInput = (id: string, cb: (v: string) => void) => {
    const el = document.getElementById(id) as HTMLInputElement | HTMLSelectElement | null;
    if (el) el.onchange = () => cb(el.value);
  };
  bindInput("new-m-name", (v) => { newMemberName = v; });
  bindInput("new-m-model", (v) => { newMemberModel = v; });
  bindInput("new-m-effort", (v) => { newMemberEffort = v as EffortLevel; });

  const addMemberBtn = document.getElementById("btn-add-member");
  if (addMemberBtn) addMemberBtn.onclick = () => addNewMemberToDraft();

  // Member edits (bound by stable member ID + live oninput tracking)
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-m-id]").forEach((el) => {
    const applyMemberEdit = (reRender: boolean) => {
      const memberId = el.dataset.mId;
      const field = el.dataset.mField;
      const target = draftConfig.members.find((m) => m.id === memberId);
      if (!target || !field) return;
      if (field === "enabled") target.enabled = (el as HTMLInputElement).checked;
      else if (field === "name") target.name = el.value.trim() || target.id;
      else if (field === "model") target.model = el.value.trim() || target.model;
      else if (field === "effort") target.effort = el.value as EffortLevel;
      else if (field === "timeoutSec") target.timeoutSec = Math.max(0, Number(el.value) || 0);
      if (reRender) render();
    };
    if (el.tagName.toLowerCase() === "input" && (el as HTMLInputElement).type !== "checkbox") {
      el.oninput = () => applyMemberEdit(false);
    }
    el.onchange = () => applyMemberEdit(true);
  });

  document.querySelectorAll<HTMLButtonElement>("[data-del-member]").forEach((btn) => {
    btn.onclick = () => {
      const memberId = btn.dataset.delMember;
      const idx = draftConfig.members.findIndex((m) => m.id === memberId);
      if (idx < 0) return;
      const [removed] = draftConfig.members.splice(idx, 1);
      for (const r of ["advisor", "worker", "reviewer"] as RoleId[]) {
        draftConfig.roles[r].candidates = draftConfig.roles[r].candidates.filter((id) => id !== removed.id);
      }
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-probe-member]").forEach((btn) => {
    btn.onclick = () => {
      const mid = btn.dataset.probeMember;
      if (mid) void handleProbeSingleMember(mid);
    };
  });

  // Role chain actions
  document.querySelectorAll<HTMLButtonElement>("[data-move]").forEach((btn) => {
    btn.onclick = () => {
      const [roleId, idxStr, deltaStr] = (btn.dataset.move ?? "").split(":");
      const r = draftConfig.roles[roleId as RoleId];
      const i = Number(idxStr);
      const j = i + Number(deltaStr);
      if (!r || j < 0 || j >= r.candidates.length) return;
      [r.candidates[i], r.candidates[j]] = [r.candidates[j], r.candidates[i]];
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-rm-cand]").forEach((btn) => {
    btn.onclick = () => {
      const [roleId, idxStr] = (btn.dataset.rmCand ?? "").split(":");
      const r = draftConfig.roles[roleId as RoleId];
      if (r) r.candidates.splice(Number(idxStr), 1);
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-add-cand]").forEach((btn) => {
    btn.onclick = () => {
      const roleId = btn.dataset.addCand as RoleId;
      const sel = document.getElementById(`add-cand-sel-${roleId}`) as HTMLSelectElement | null;
      if (!sel?.value) return;
      const r = draftConfig.roles[roleId];
      if (r && !r.candidates.includes(sel.value)) r.candidates.push(sel.value);
      render();
    };
  });

  bindInput("rev-deep-effort", (v) => { draftConfig.roles.reviewer.deepReviewEffort = v as EffortLevel; render(); });
  bindInput("rev-max-rounds", (v) => { draftConfig.roles.reviewer.maxReviewRounds = Math.min(5, Math.max(1, Number(v) || 2)); render(); });

  const redactEl = document.getElementById("sec-redact") as HTMLInputElement | null;
  if (redactEl) redactEl.onchange = () => { draftConfig.security.redactSecrets = redactEl.checked; render(); };
  bindInput("ui-locale", (v) => { draftConfig.ui.locale = v === "en" ? "en" : "zh-CN"; render(); });

  const saveMembersBtn = document.getElementById("btn-save-members");
  if (saveMembersBtn) saveMembersBtn.onclick = () => void handleSaveConfig();
  const saveRolesBtn = document.getElementById("btn-save-roles");
  if (saveRolesBtn) saveRolesBtn.onclick = () => void handleSaveConfig();

  // History
  document.querySelectorAll<HTMLButtonElement>("[data-filter]").forEach((btn) => {
    btn.onclick = () => {
      historyFilter = btn.dataset.filter as "all" | RoleId;
      render();
    };
  });

  document.querySelectorAll<HTMLElement>("[data-run-id]").forEach((item) => {
    item.onclick = () => {
      const id = item.dataset.runId;
      if (id) void handleSelectRun(id);
    };
  });

  const refreshHistBtn = document.getElementById("btn-refresh-history");
  if (refreshHistBtn) refreshHistBtn.onclick = () => void fetchState();
  const clearHistBtn = document.getElementById("btn-clear-history");
  if (clearHistBtn) clearHistBtn.onclick = () => void handleClearHistory();
  const closeDetailBtn = document.getElementById("btn-close-detail");
  if (closeDetailBtn) {
    closeDetailBtn.onclick = () => {
      selectedRunId = null;
      selectedRunDetail = null;
      render();
    };
  }
  const copySessionBtn = document.getElementById("btn-copy-session");
  if (copySessionBtn) {
    copySessionBtn.onclick = async () => {
      const sid = copySessionBtn.dataset.session;
      if (!sid) return;
      await copyText(sid);
    };
  }

  // v3.1 Subscription Radar, Secure Vault & Custom Relay bindings
  const scanBtn = document.getElementById("btn-scan-subs");
  if (scanBtn) scanBtn.onclick = () => void handleDiscoverSubscriptions(false);

  for (const id of ["btn-open-vault", "btn-open-vault-members", "btn-open-vault-relay", "btn-open-vault-guide"]) {
    const el = document.getElementById(id);
    if (el) el.onclick = () => void handleOpenVaultPanel();
  }

  document.querySelectorAll<HTMLButtonElement>("[data-open-vault-inline]").forEach((btn) => {
    btn.onclick = () => void handleOpenVaultPanel();
  });

  document.querySelectorAll<HTMLButtonElement>("[data-cli-login]").forEach((btn) => {
    btn.onclick = () => {
      const pid = btn.dataset.cliLogin as CliLoginProviderId | undefined;
      if (pid) void handleStartCliLogin(pid);
    };
  });

  bindCliLoginBannerEvents(document);
  bindExternalLinks(document);

  document.querySelectorAll<HTMLButtonElement>("[data-copy-cmd]").forEach((btn) => {
    btn.onclick = () => {
      const cmd = btn.dataset.copyCmd;
      if (cmd) void copyText(cmd);
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-quick-add]").forEach((btn) => {
    btn.onclick = () => {
      const pid = btn.dataset.quickAdd;
      const model = btn.dataset.quickModel || undefined;
      if (pid) void quickAddDiscoveredProvider(pid, model);
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-goto-provider]").forEach((btn) => {
    btn.onclick = () => {
      const pid = btn.dataset.gotoProvider;
      if (!pid) return;
      const spec = providerById(pid);
      if (spec) {
        newProviderId = spec.id;
        newMemberName = isEn() ? spec.labelEn : spec.label;
        newMemberModel = spec.defaultModel;
      }
      activeTab = "members";
      render();
    };
  });

  const saveVaultBtn = document.getElementById("btn-save-vault");
  if (saveVaultBtn) {
    saveVaultBtn.onclick = () => {
      const envName = saveVaultBtn.dataset.vaultEnv;
      const inputEl = document.getElementById("vault-key-input") as HTMLInputElement | null;
      if (envName) void handleSaveVaultSecret(envName, inputEl);
    };
  }

  document.querySelectorAll<HTMLButtonElement>("[data-del-vault]").forEach((btn) => {
    btn.onclick = () => {
      const envName = btn.dataset.delVault;
      if (envName) void handleDeleteVaultSecret(envName);
    };
  });

  const toggleRelayBtn = document.getElementById("btn-toggle-relay");
  if (toggleRelayBtn) {
    toggleRelayBtn.onclick = () => {
      showRelayDrawer = !showRelayDrawer;
      render();
    };
  }
  const closeRelayBtn = document.getElementById("btn-close-relay");
  if (closeRelayBtn) {
    closeRelayBtn.onclick = () => {
      showRelayDrawer = false;
      render();
    };
  }
  const saveRelayBtn = document.getElementById("btn-save-relay");
  if (saveRelayBtn) saveRelayBtn.onclick = () => void handleSaveCustomRelay();

  document.querySelectorAll<HTMLButtonElement>("[data-del-relay]").forEach((btn) => {
    btn.onclick = () => {
      const rid = btn.dataset.delRelay;
      if (rid) void handleDeleteCustomRelay(rid);
    };
  });
}

function render() {
  const root = document.getElementById("app");
  if (!root) return;
  if (!state) {
    root.innerHTML = `<div class="loading-screen"><div class="spinner"></div><span>正在连接多模型协同服务…</span></div>`;
    return;
  }

  const tr = t();
  let body = "";
  if (activeTab === "overview") body = renderOverview();
  else if (activeTab === "members") body = renderMembers();
  else if (activeTab === "roles") body = renderRolesAndSecurity();
  else if (activeTab === "history") body = renderHistory();
  else body = renderGuide();

  const dirtyPill = hasUnsavedChanges()
    ? `<button class="btn btn-primary btn-sm" id="btn-save-top" ${isSaving ? "disabled" : ""}>● ${esc(isSaving ? tr.saving : tr.save)}</button>`
    : "";

  root.innerHTML = `
    <div class="topbar">
      <div class="brand">
        <div class="brand-icon" aria-hidden="true">
          <svg viewBox="0 0 128 128" width="24" height="24">
            <line x1="64" y1="30" x2="34" y2="90" stroke="#38BDF8" stroke-width="7" stroke-linecap="round"/>
            <line x1="64" y1="30" x2="94" y2="90" stroke="#818CF8" stroke-width="7" stroke-linecap="round"/>
            <line x1="34" y1="90" x2="94" y2="90" stroke="#10B981" stroke-width="7" stroke-linecap="round"/>
            <circle cx="64" cy="30" r="14" fill="#38BDF8"/>
            <circle cx="34" cy="90" r="13" fill="#10B981"/>
            <circle cx="94" cy="90" r="13" fill="#818CF8"/>
          </svg>
        </div>
        <div>
          <h1>${esc(tr.title)}</h1>
          <p>${esc(tr.subtitle)}</p>
        </div>
      </div>
      <div class="topbar-actions">
        ${dirtyPill}
        <button class="btn" id="btn-refresh">${esc(tr.refresh)}</button>
        <button class="btn btn-primary" id="btn-health" ${isCheckingHealth ? "disabled" : ""}>
          ${isCheckingHealth ? `<span class="spinner" style="width:12px;height:12px;border-width:2px;border-top-color:#fff;"></span>` : ""}
          ${esc(isCheckingHealth ? tr.runningHealth : tr.runHealth)}
        </button>
      </div>
    </div>

    <div class="tabs">
      <button class="tab-btn ${activeTab === "overview" ? "active" : ""}" data-tab="overview">${esc(tr.tabOverview)}</button>
      <button class="tab-btn ${activeTab === "members" ? "active" : ""}" data-tab="members">${esc(tr.tabMembers)} (${draftConfig.members.length})</button>
      <button class="tab-btn ${activeTab === "roles" ? "active" : ""}" data-tab="roles">${esc(tr.tabRoles)}</button>
      <button class="tab-btn ${activeTab === "history" ? "active" : ""}" data-tab="history">${esc(tr.tabHistory)} (${state.recentRuns.length})</button>
      <button class="tab-btn ${activeTab === "guide" ? "active" : ""}" data-tab="guide">${esc(tr.tabGuide)}</button>
    </div>

    ${body}
    <div id="toast-slot">${toastMessage ? `<div class="toast">${esc(toastMessage)}</div>` : ""}</div>
  `;

  bindEvents();
  const topSave = document.getElementById("btn-save-top");
  if (topSave) topSave.onclick = () => void handleSaveConfig();
}

function applyHostContext() {
  const ctx = app.getHostContext();
  if (ctx?.theme) applyDocumentTheme(ctx.theme);
  if (ctx?.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx?.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
}

app.ontoolinput = () => { render(); };
app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: DashboardState }).structuredContent;
  if (sc && sc.config && sc.env) syncFromState(sc);
  else void fetchState();
};
app.onhostcontextchanged = (ctx) => {
  if (ctx.theme) applyDocumentTheme(ctx.theme);
  if (ctx.styles?.variables) applyHostStyleVariables(ctx.styles.variables);
  if (ctx.styles?.css?.fonts) applyHostFonts(ctx.styles.css.fonts);
};

async function bootstrap() {
  if (isHttpMode) {
    const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches;
    applyDocumentTheme(prefersDark ? "dark" : "light");
    const hash = window.location.hash || "";
    const match = hash.match(/[#&]t=([a-f0-9]+)/i);
    const token = match?.[1] ?? "";
    if (token) {
      window.history.replaceState(null, "", window.location.pathname);
    }
    try {
      httpSessionProof = window.sessionStorage.getItem(PROOF_STORAGE_KEY) ?? "";
    } catch {
      httpSessionProof = "";
    }
    const authRes = await fetch("/api/auth", {
      method: "POST",
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        "X-M3T-Request": "1",
        ...(httpSessionProof ? { "X-M3T-Proof": httpSessionProof } : {}),
      },
      body: JSON.stringify({ token }),
    });
    const authJson = (await authRes.json().catch(() => ({}))) as { ok?: boolean; proof?: string };
    if (!authRes.ok || !authJson.proof) {
      const root = document.getElementById("app");
      if (root) {
        root.innerHTML = `<div class="loading-screen"><span>面板认证令牌已失效，请回到 Codex 重新调用 open_dashboard 打开面板。</span></div>`;
      }
      return;
    }
    httpSessionProof = authJson.proof;
    try {
      window.sessionStorage.setItem(PROOF_STORAGE_KEY, httpSessionProof);
    } catch {
      /* ignore */
    }
    canSendMessage = false;
    await fetchState();
    void handleDiscoverSubscriptions(true);
    return;
  }
  await app.connect();
  applyHostContext();
  canSendMessage = Boolean(app.getHostCapabilities()?.message);
  if (!state) await fetchState();
  else render();
  void handleDiscoverSubscriptions(true);
}

window.addEventListener("beforeunload", stopCliLoginPolling);
window.addEventListener("focus", () => {
  if (cliLoginState?.status === "opened_terminal" && !isEditingSensitiveForm()) {
    void pollCliLoginStatus();
  }
});
void bootstrap();
