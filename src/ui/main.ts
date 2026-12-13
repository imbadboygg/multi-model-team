import {
  App,
  applyDocumentTheme,
  applyHostFonts,
  applyHostStyleVariables,
} from "@modelcontextprotocol/ext-apps";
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
    addMemberTitle: "添加新的 AI 成员（15 个内置厂商任选）",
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
    keysSafety: "安全红线：密钥只从本机环境变量或 CLI 登录态读取，绝不落盘；自定义私有端点仅支持在本机 providers.local.json 中人工配置。",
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
    addMemberTitle: "Add a New AI Member (15 Built-in Providers)",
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
    keysSafety: "Security guardrail: API keys are read only from host env vars or CLI logins. Custom private endpoints must be registered locally in providers.local.json.",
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
let newProviderId = "qwen";
let newMemberName = "通义千问";
let newMemberModel = "qwen-plus";
let newMemberEffort: EffortLevel = "high";
let toastTimer: number | undefined;
let toastMessage = "";
let canSendMessage = false;

const app = new App({ name: "multi-model-team", version: "3.0.0" }, {});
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

function showToast(msg: string) {
  toastMessage = msg;
  render();
  if (toastTimer) window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastMessage = "";
    render();
  }, 3000);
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
    cli: isEn() ? "Local CLI" : "本机 CLI",
    "cloud-cn": isEn() ? "China Cloud" : "国产云端",
    "cloud-global": isEn() ? "Global Cloud" : "国际云端",
    local: isEn() ? "Local Free" : "本机免费",
    manual: isEn() ? "Manual" : "零费用兜底",
  };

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
          <select class="select" data-m-idx="${idx}" data-m-field="effort">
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
            ${probe?.credentialEnv ? `<span class="badge ${probe.credentialSet ? "badge-ok" : "badge-warn"} mono">${esc(probe.credentialEnv)}: ${probe.credentialSet ? "✓" : "未设"}</span>` : ""}
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            <label style="display:flex;align-items:center;gap:4px;font-size:12px;cursor:pointer;">
              <input type="checkbox" data-m-idx="${idx}" data-m-field="enabled" ${m.enabled ? "checked" : ""} /> 启用
            </label>
            <button class="btn btn-sm" data-probe-member="${esc(m.id)}" ${probingMemberId === m.id ? "disabled" : ""}>
              ${esc(probingMemberId === m.id ? tr.testingOne : tr.testOne)}
            </button>
            <button class="btn btn-sm btn-danger" data-del-member="${idx}">${esc(tr.deleteMember)}</button>
          </div>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>${esc(tr.memberNameLabel)}</label>
            <input class="input" data-m-idx="${idx}" data-m-field="name" value="${esc(m.name)}" />
          </div>
          <div class="field">
            <label>${esc(tr.modelLabel)}</label>
            <input class="input mono" list="mlist-${idx}" data-m-idx="${idx}" data-m-field="model" value="${esc(m.model)}" />
            <datalist id="mlist-${idx}">
              ${suggestions.map((s) => `<option value="${esc(s)}"></option>`).join("")}
            </datalist>
          </div>
          ${effortSelect}
          <div class="field">
            <label>${esc(tr.timeoutLabel)}</label>
            <input class="input" type="number" min="0" step="60" data-m-idx="${idx}" data-m-field="timeoutSec" value="${esc(m.timeoutSec)}" />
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
      <div class="section-title">${esc(tr.addMemberTitle)}</div>
      <div class="provider-grid">
        ${st.providers
          .map(
            (p) => `
          <button class="provider-chip ${p.id === selectedSpec.id ? "active" : ""}" data-pick-provider="${esc(p.id)}">
            <span class="p-name">${esc(isEn() ? p.labelEn : p.label)}</span>
            <span class="p-sub">${esc(categoryLabels[p.category] ?? p.category)}${p.credentialEnv ? ` · ${esc(p.credentialEnv)}` : ""}</span>
          </button>`,
          )
          .join("")}
      </div>
      <div class="form-grid">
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
        <div class="step-num done">✓</div>
        <div>
          <strong>1. 插件运行环境就绪（${esc(st.env.platform)} · Node ${esc(st.env.nodeVersion)}）</strong>
          <div class="muted">本插件内置 15 个海内外厂商与本地模型预设，可自由在「AI 成员池」里增删组合。</div>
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

  // Member edits
  document.querySelectorAll<HTMLInputElement | HTMLSelectElement>("[data-m-idx]").forEach((el) => {
    el.onchange = () => {
      const idx = Number(el.dataset.mIdx);
      const field = el.dataset.mField;
      const target = draftConfig.members[idx];
      if (!target || !field) return;
      if (field === "enabled") target.enabled = (el as HTMLInputElement).checked;
      else if (field === "name") target.name = el.value.trim() || target.id;
      else if (field === "model") target.model = el.value.trim() || target.model;
      else if (field === "effort") target.effort = el.value as EffortLevel;
      else if (field === "timeoutSec") target.timeoutSec = Math.max(0, Number(el.value) || 0);
      render();
    };
  });

  document.querySelectorAll<HTMLButtonElement>("[data-del-member]").forEach((btn) => {
    btn.onclick = () => {
      const idx = Number(btn.dataset.delMember);
      const removed = draftConfig.members[idx];
      if (!removed) return;
      draftConfig.members.splice(idx, 1);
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
      try {
        await navigator.clipboard.writeText(sid);
        showToast(t().copiedToast);
      } catch {
        showToast(sid);
      }
    };
  }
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
    ${toastMessage ? `<div class="toast">${esc(toastMessage)}</div>` : ""}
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
    return;
  }
  await app.connect();
  applyHostContext();
  canSendMessage = Boolean(app.getHostCapabilities()?.message);
  if (!state) await fetchState();
  else render();
}

void bootstrap();
