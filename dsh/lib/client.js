/**
 * dsh-multi-model-team —— DeepSeek Harness 客户端半边：挂载到「设置 → 多模型协同」
 * 使用 DSH 原生 window.__ModuleLoader__ + React + --dsw-alias-* 主题变量（深浅色及皮肤自适应）
 */
window.__ModuleLoader__.load({
  id: "dsh-multi-model-team",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const { createElement: h, useCallback, useEffect, useState } = React;

    const API = "/dsh-multi-model/api";
    const CSS_TAG = "dsh-multi-model-team/section.css";
    const EFFORTS = ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"];

    const CSS = [
      ".m3d{max-width:860px;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:12px;font-size:13px;line-height:1.5}",
      ".m3d-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}",
      ".m3d-title{margin:0;font-size:16px;font-weight:600;line-height:24px}",
      ".m3d-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px}",
      ".m3d-tabs{display:flex;gap:6px;flex-wrap:wrap}",
      ".m3d-tab{background:transparent;border:1px solid transparent;border-radius:7px;color:var(--dsw-alias-label-secondary);padding:5px 11px;cursor:pointer;font-size:12.5px}",
      ".m3d-tab:hover{background:rgba(127,127,127,.08);color:var(--dsw-alias-label-primary)}",
      ".m3d-tab.on{background:rgba(127,127,127,.12);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600}",
      ".m3d-btn{background:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-label-primary-foreground,#fff);border:none;border-radius:6px;font-size:12.5px;height:29px;padding:0 11px;cursor:pointer;display:inline-flex;align-items:center;gap:5px}",
      ".m3d-btn:disabled{opacity:.5;cursor:default}",
      ".m3d-btn2{background:transparent;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}",
      ".m3d-btn-err{background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.25);color:var(--dsw-alias-state-error-primary,#dc2626)}",
      ".m3d-btn-sm{height:24px;padding:0 8px;font-size:11.5px}",
      ".m3d-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px}",
      ".m3d-card{background:rgba(127,127,127,.05);border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;padding:12px}",
      ".m3d-row-top{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px}",
      ".m3d-badge{display:inline-flex;align-items:center;padding:1px 7px;border-radius:999px;font-size:11px;font-weight:600}",
      ".m3d-ok{background:rgba(16,185,129,.14);color:#10b981}",
      ".m3d-warn{background:rgba(245,158,11,.15);color:#d97706}",
      ".m3d-err{background:rgba(239,68,68,.14);color:var(--dsw-alias-state-error-primary,#dc2626)}",
      ".m3d-info{background:rgba(59,130,246,.14);color:#3b82f6}",
      ".m3d-meta{display:flex;flex-direction:column;gap:4px;font-size:12px;color:var(--dsw-alias-label-secondary)}",
      ".m3d-meta-line{display:flex;justify-content:space-between;gap:8px;align-items:center}",
      ".m3d-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;word-break:break-all}",
      ".m3d-muted{color:var(--dsw-alias-label-tertiary);font-size:12px}",
      ".m3d-banner{padding:9px 11px;border-radius:8px;background:rgba(59,130,246,.1);color:var(--dsw-alias-label-secondary);font-size:12px}",
      ".m3d-hint{margin-top:6px;padding:7px 9px;border-radius:6px;background:rgba(245,158,11,.12);color:#d97706;font-size:11.5px}",
      ".m3d-form{display:grid;grid-template-columns:repeat(auto-fit,minmax(185px,1fr));gap:10px}",
      ".m3d-field{display:flex;flex-direction:column;gap:4px}",
      ".m3d-field label{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary)}",
      ".m3d-input,.m3d-select{background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-primary);font-size:12.5px;height:28px;padding:0 8px;width:100%;outline:none}",
      ".m3d-input:focus,.m3d-select:focus{border-color:var(--dsw-alias-brand-primary,#2563eb)}",
      ".m3d-pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(155px,1fr));gap:7px;margin-bottom:10px}",
      ".m3d-pchip{text-align:left;padding:7px 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer}",
      ".m3d-pchip.on{border-color:var(--dsw-alias-brand-primary,#2563eb);background:rgba(59,130,246,.1)}",
      ".m3d-chain{display:flex;flex-direction:column;gap:6px;margin-bottom:8px}",
      ".m3d-chain-row{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 9px;border-radius:7px;border:.5px solid var(--dsw-alias-border-l2);background:rgba(127,127,127,.03)}",
      ".m3d-pre{white-space:pre-wrap;word-break:break-word;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.5;background:rgba(127,127,127,.08);border-radius:8px;padding:10px;max-height:300px;overflow:auto;margin:8px 0 0}",
      ".m3d-run{padding:9px 11px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:rgba(127,127,127,.04);cursor:pointer}",
      ".m3d-run.on{border-color:var(--dsw-alias-brand-primary,#2563eb)}",
      ".m3d-msg{font-size:12px;padding:8px 10px;border-radius:7px;background:rgba(16,185,129,.12);color:#10b981}",
      ".m3d-msg.err{background:rgba(239,68,68,.12);color:var(--dsw-alias-state-error-primary,#dc2626)}",
    ].join("");

    function useStyleOnce() {
      useEffect(() => {
        if (typeof document === "undefined") return;
        if (!document.getElementById(CSS_TAG)) {
          const el = document.createElement("style");
          el.id = CSS_TAG;
          el.textContent = CSS;
          document.head.appendChild(el);
        }
      }, []);
    }

    async function apiJson(path, options) {
      const res = await fetch(API + path, {
        headers: { "Content-Type": "application/json" },
        ...options,
      });
      const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
      if (!res.ok || data.ok === false) {
        throw new Error(data.error || `请求失败 (HTTP ${res.status})`);
      }
      return data;
    }

    function fmtMs(ms) {
      if (!Number.isFinite(ms) || ms <= 0) return "<1s";
      return ms < 1000 ? `${ms}ms` : `${(ms / 1000).toFixed(1)}s`;
    }

    function statusClass(s) {
      if (s === "ready" || s === "ok" || s === "PASS") return "m3d-ok";
      if (s === "degraded" || s === "suggest" || s === "timeout") return "m3d-warn";
      if (s === "clipboard") return "m3d-info";
      return "m3d-err";
    }

    function MultiModelSection() {
      useStyleOnce();
      const [state, setState] = useState(null);
      const [draft, setDraft] = useState(null);
      const [tab, setTab] = useState("overview");
      const [busy, setBusy] = useState("");
      const [msg, setMsg] = useState(null);
      const [pendingPreset, setPendingPreset] = useState(null);
      const [confirmClear, setConfirmClear] = useState(false);
      const [probeMap, setProbeMap] = useState({});
      const [selectedRunId, setSelectedRunId] = useState(null);
      const [selectedDetail, setSelectedDetail] = useState(null);
      const [newProv, setNewProv] = useState("qwen");
      const [newName, setNewName] = useState("通义千问");
      const [newModel, setNewModel] = useState("qwen-plus");
      const [newEffort, setNewEffort] = useState("high");
      const [candPick, setCandPick] = useState({});

      const applyLoaded = useCallback((nextState) => {
        setState(nextState);
        const disk = nextState.diskConfig || nextState.config;
        setDraft(JSON.parse(JSON.stringify(disk)));
      }, []);

      const load = useCallback(async () => {
        setBusy("load");
        try {
          const data = await apiJson("/state", { method: "GET" });
          applyLoaded(data.state);
          setMsg(null);
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      }, [applyLoaded]);

      useEffect(() => { load(); }, [load]);

      const dirty = Boolean(state && draft && JSON.stringify(draft) !== JSON.stringify(state.diskConfig || state.config));

      const save = async () => {
        if (!draft || !state) return;
        setBusy("save");
        try {
          const data = await apiJson("/config", {
            method: "POST",
            body: JSON.stringify({ config: draft, expectedRevision: state.configRevision }),
          });
          applyLoaded(data.state);
          setSelectedDetail(null);
          setMsg({ err: false, text: "配置已保存并立即生效" });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const applyPreset = async (presetId) => {
        if (pendingPreset !== presetId) {
          setPendingPreset(presetId);
          return;
        }
        setPendingPreset(null);
        setBusy("preset");
        try {
          const data = await apiJson("/preset", {
            method: "POST",
            body: JSON.stringify({ presetId, expectedRevision: state?.configRevision }),
          });
          applyLoaded(data.state);
          setMsg({ err: false, text: "已切换团队套餐" });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const runHealth = async () => {
        setBusy("health");
        try {
          const data = await apiJson("/health", { method: "POST", body: "{}" });
          setState((s) => (s ? { ...s, lastHealthCheck: data.result } : s));
          const map = {};
          for (const it of data.result.items || []) map[it.memberId] = it;
          setProbeMap((prev) => ({ ...prev, ...map }));
          setMsg({ err: !data.result.overallOk, text: data.result.overallOk ? "连通性自检全部通过" : "部分通道未通过，请看下方提示" });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const probeMember = async (memberId) => {
        if (dirty) {
          setMsg({ err: true, text: "请先点击「保存配置」后再单测该成员" });
          return;
        }
        setBusy("probe:" + memberId);
        try {
          const data = await apiJson("/probe-member", {
            method: "POST",
            body: JSON.stringify({ memberId }),
          });
          setProbeMap((prev) => ({ ...prev, [memberId]: data.item }));
          setMsg({ err: !data.item.ok, text: `${data.item.name}: ${data.item.ok ? "PASS" : data.item.message}` });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const openRun = async (id) => {
        setSelectedRunId(id);
        setSelectedDetail(null);
        try {
          const data = await apiJson("/run?id=" + encodeURIComponent(id), { method: "GET" });
          setSelectedDetail(data.detail);
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        }
      };

      const clearHistory = async () => {
        if (!confirmClear) {
          setConfirmClear(true);
          return;
        }
        setConfirmClear(false);
        setBusy("clear");
        try {
          await apiJson("/clear-history", { method: "POST", body: JSON.stringify({ confirm: true }) });
          setSelectedRunId(null);
          setSelectedDetail(null);
          await load();
          setMsg({ err: false, text: "协同历史已清空" });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      if (!state || !draft) {
        return h("div", { className: "m3d" },
          h("h3", { className: "m3d-title" }, "多模型协同"),
          msg ? h("div", { className: "m3d-msg err" }, msg.text) : h("div", { className: "m3d-muted" }, "正在加载配置与本机探测状态…"));
      }

      const providers = state.providers || [];
      const providerMap = new Map(providers.map((p) => [p.id, p]));
      const memberProbeMap = new Map((state.env.members || []).map((m) => [m.memberId, m]));
      const selectedProv = providerMap.get(newProv) || providers[0];

      const updateDraft = (fn) => {
        setDraft((prev) => {
          const next = JSON.parse(JSON.stringify(prev));
          fn(next);
          return next;
        });
      };

      const addMember = () => {
        if (!selectedProv) return;
        if (draft.members.length >= 20) {
          setMsg({ err: true, text: "最多支持 20 个 AI 成员" });
          return;
        }
        const base = selectedProv.id.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
        const used = new Set(draft.members.map((m) => m.id));
        let idx = 1;
        while (used.has(`${base}-${idx}`)) idx += 1;
        const m = {
          id: `${base}-${idx}`,
          name: (newName || "").trim() || selectedProv.label,
          providerId: selectedProv.id,
          model: (newModel || "").trim() || selectedProv.defaultModel,
          timeoutSec: 0,
          enabled: true,
        };
        if (selectedProv.supportsEffort) m.effort = newEffort;
        updateDraft((d) => { d.members.push(m); });
        setMsg({ err: false, text: `已添加「${m.name}」，请点右上角「保存配置」生效` });
      };

      const roleMeta = [
        { id: "advisor", title: "架构军师 (advisor)", desc: "背靠背规划 · 逻辑挑刺 · 文案润色" },
        { id: "worker", title: "执行工程师 (worker)", desc: "独立后端 · 算法 · 疑难排查" },
        { id: "reviewer", title: "代码审查员 (reviewer)", desc: "合并前分级质检 · 最多 2 轮防卡死" },
      ];

      return h("div", { className: "m3d" },
        // Header
        h("div", { className: "m3d-head" },
          h("div", null,
            h("h3", { className: "m3d-title" }, "多模型协同团队（DSH 原生版）"),
            h("p", { className: "m3d-sub" }, "DSH 总管 + 自由 AI 成员池（15 个内置厂商预设，配置独立存于 ~/.dsh/multi-model-team）")),
          h("div", { style: { display: "flex", gap: "8px", flexWrap: "wrap" } },
            dirty ? h("button", { className: "m3d-btn", onClick: save, disabled: !!busy }, busy === "save" ? "保存中…" : "● 保存配置") : null,
            h("button", { className: "m3d-btn m3d-btn2", onClick: load, disabled: !!busy }, "刷新"),
            h("button", { className: "m3d-btn", onClick: runHealth, disabled: !!busy }, busy === "health" ? "自检中…" : "一键连通自检"))),

        msg ? h("div", { className: "m3d-msg" + (msg.err ? " err" : "") }, msg.text) : null,

        // Tabs
        h("div", { className: "m3d-tabs" },
          [
            ["overview", "总览与套餐"],
            ["members", `AI 成员池 (${draft.members.length})`],
            ["roles", "岗位指派与安全"],
            ["history", `协同历史 (${(state.recentRuns || []).length})`],
          ].map(([id, label]) =>
            h("button", {
              key: id,
              className: "m3d-tab" + (tab === id ? " on" : ""),
              onClick: () => { setTab(id); setPendingPreset(null); setConfirmClear(false); },
            }, label))),

        // Tab 1: Overview & Presets
        tab === "overview" ? h("div", { style: { display: "flex", flexDirection: "column", gap: "12px" } },
          h("div", { className: "m3d-grid" },
            (state.presets || []).map((p) =>
              h("div", { key: p.id, className: "m3d-card", style: { display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "8px" } },
                h("div", null,
                  h("strong", null, p.title),
                  h("div", { className: "m3d-muted", style: { marginTop: "3px" } }, p.description)),
                h("button", {
                  className: "m3d-btn m3d-btn-sm" + (pendingPreset === p.id ? "" : " m3d-btn2"),
                  disabled: !!busy,
                  onClick: () => applyPreset(p.id),
                }, pendingPreset === p.id ? "确认替换成员？" : "一键套用")))),

          h("div", { className: "m3d-grid" },
            h("div", { className: "m3d-card" },
              h("div", { className: "m3d-row-top" },
                h("strong", null, "DeepSeek Harness"),
                h("span", { className: "m3d-badge m3d-info" }, "宿主总管")),
              h("div", { className: "m3d-meta" },
                h("div", { className: "m3d-meta-line" }, h("span", null, "工具注册"), h("span", { className: "m3d-mono" }, "4 个原生工具")),
                h("div", { className: "m3d-meta-line" }, h("span", null, "数据目录"), h("span", { className: "m3d-mono" }, state.env.dataDir)))),
            roleMeta.map((rm) => {
              const rs = state.env.roles[rm.id];
              return h("div", { key: rm.id, className: "m3d-card" },
                h("div", { className: "m3d-row-top" },
                  h("strong", null, rm.title.split(" ")[0]),
                  h("span", { className: "m3d-badge " + statusClass(rs.status) }, rs.status === "ready" ? "已就绪" : rs.status === "degraded" ? "降级可用" : "未就绪")),
                h("div", { className: "m3d-meta" },
                  h("div", { className: "m3d-meta-line" }, h("span", null, "主力"), h("strong", null, rs.activeMemberName || "未配置")),
                  h("div", { className: "m3d-meta-line" }, h("span", null, "模型"), h("span", { className: "m3d-mono" }, rs.activeModel || "-")),
                  h("div", { className: "m3d-meta-line" }, h("span", null, "能力"), h("span", { className: "m3d-mono" }, rs.capabilityMode))));
            })),

          h("div", { className: "m3d-card" },
            h("div", { className: "m3d-row-top" },
              h("strong", null, "连通性实测结果"),
              state.lastHealthCheck ? h("span", { className: "m3d-muted" }, new Date(state.lastHealthCheck.checkedAt).toLocaleTimeString()) : null),
            state.lastHealthCheck
              ? (state.lastHealthCheck.items || []).map((it) =>
                  h("div", { key: it.memberId, style: { padding: "7px 0", borderTop: ".5px solid var(--dsw-alias-border-l2)" } },
                    h("div", { className: "m3d-row-top", style: { marginBottom: "2px" } },
                      h("span", null, h("strong", null, it.name), " ", h("span", { className: "m3d-badge " + (it.ok ? "m3d-ok" : "m3d-err") }, it.ok ? "PASS" : "FAIL"), " ", h("span", { className: "m3d-mono m3d-muted" }, it.model)),
                      h("span", { className: "m3d-mono m3d-muted" }, fmtMs(it.latencyMs))),
                    h("div", { className: "m3d-muted" }, it.message),
                    it.fixHint ? h("div", { className: "m3d-hint" }, it.fixHint) : null))
              : h("div", { className: "m3d-muted" }, "点击右上角「一键连通自检」测试当前各岗位主力 AI 真实连通状态。"))) : null,

        // Tab 2: AI Members
        tab === "members" ? h("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } },
          h("div", { className: "m3d-banner" }, "安全承诺：API Key 只从本机环境变量或 CLI 登录态读取，绝不写入配置文件；私有中转端点仅限在本机 providers.local.json 人工登记。"),
          h("div", { className: "m3d-card" },
            h("strong", { style: { display: "block", marginBottom: "8px" } }, "添加新的 AI 成员（15 个内置厂商任选）"),
            h("div", { className: "m3d-pgrid" },
              providers.map((p) =>
                h("button", {
                  key: p.id,
                  className: "m3d-pchip" + (selectedProv && p.id === selectedProv.id ? " on" : ""),
                  onClick: () => { setNewProv(p.id); setNewName(p.label); setNewModel(p.defaultModel); },
                },
                h("div", { style: { fontWeight: 600, fontSize: "12px" } }, p.label),
                h("div", { className: "m3d-muted", style: { fontSize: "11px" } }, p.credentialEnv || p.adapter)))),
            h("div", { className: "m3d-form" },
              h("div", { className: "m3d-field" },
                h("label", null, "成员名称"),
                h("input", { className: "m3d-input", value: newName, onChange: (e) => setNewName(e.target.value) })),
              h("div", { className: "m3d-field" },
                h("label", null, "模型名"),
                h("input", { className: "m3d-input m3d-mono", value: newModel, onChange: (e) => setNewModel(e.target.value) })),
              selectedProv && selectedProv.supportsEffort ? h("div", { className: "m3d-field" },
                h("label", null, "推理深度"),
                h("select", { className: "m3d-select", value: newEffort, onChange: (e) => setNewEffort(e.target.value) },
                  EFFORTS.map((lv) => h("option", { key: lv, value: lv }, lv)))) : null,
              h("div", { className: "m3d-field", style: { justifyContent: "flex-end" } },
                h("button", { className: "m3d-btn", onClick: addMember }, "+ 添加到成员池")))),

          draft.members.map((m, idx) => {
            const spec = providerMap.get(m.providerId);
            const pr = memberProbeMap.get(m.id);
            const live = probeMap[m.id];
            return h("div", { key: m.id, className: "m3d-card", style: { opacity: m.enabled ? 1 : 0.65 } },
              h("div", { className: "m3d-row-top" },
                h("div", { style: { display: "flex", gap: "7px", alignItems: "center", flexWrap: "wrap" } },
                  h("strong", null, m.name),
                  h("span", { className: "m3d-badge m3d-info m3d-mono" }, m.id),
                  pr ? h("span", { className: "m3d-badge " + statusClass(pr.status) }, pr.status === "ready" ? "已就绪" : pr.status === "degraded" ? "降级" : "未就绪") : null,
                  pr && pr.credentialEnv ? h("span", { className: "m3d-badge " + (pr.credentialSet ? "m3d-ok" : "m3d-warn") + " m3d-mono" }, `${pr.credentialEnv}: ${pr.credentialSet ? "✓" : "未设"}`) : null),
                h("div", { style: { display: "flex", gap: "6px", alignItems: "center" } },
                  h("label", { style: { display: "flex", gap: "4px", alignItems: "center", fontSize: "12px", cursor: "pointer" } },
                    h("input", { type: "checkbox", checked: m.enabled, onChange: (e) => updateDraft((d) => { d.members[idx].enabled = e.target.checked; }) }), "启用"),
                  h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", disabled: !!busy, onClick: () => probeMember(m.id) }, busy === "probe:" + m.id ? "测中…" : "单测"),
                  h("button", {
                    className: "m3d-btn m3d-btn-err m3d-btn-sm",
                    onClick: () => updateDraft((d) => {
                      const rmId = d.members[idx].id;
                      d.members.splice(idx, 1);
                      for (const r of ["advisor", "worker", "reviewer"]) {
                        d.roles[r].candidates = d.roles[r].candidates.filter((x) => x !== rmId);
                      }
                    }),
                  }, "移除"))),
              h("div", { className: "m3d-form" },
                h("div", { className: "m3d-field" },
                  h("label", null, "成员名称"),
                  h("input", { className: "m3d-input", value: m.name, onChange: (e) => updateDraft((d) => { d.members[idx].name = e.target.value; }) })),
                h("div", { className: "m3d-field" },
                  h("label", null, "模型名"),
                  h("input", { className: "m3d-input m3d-mono", value: m.model, onChange: (e) => updateDraft((d) => { d.members[idx].model = e.target.value; }) })),
                spec && spec.supportsEffort ? h("div", { className: "m3d-field" },
                  h("label", null, "推理深度"),
                  h("select", { className: "m3d-select", value: m.effort || "high", onChange: (e) => updateDraft((d) => { d.members[idx].effort = e.target.value; }) },
                    EFFORTS.map((lv) => h("option", { key: lv, value: lv }, lv)))) : null,
                h("div", { className: "m3d-field" },
                  h("label", null, "超时秒数（0=不限时）"),
                  h("input", { className: "m3d-input", type: "number", min: 0, step: 60, value: m.timeoutSec, onChange: (e) => updateDraft((d) => { d.members[idx].timeoutSec = Math.max(0, Number(e.target.value) || 0); }) }))),
              live ? h("div", { className: "m3d-muted", style: { marginTop: "6px" } }, `实测：${live.ok ? "PASS" : "FAIL"} · ${live.message} (${fmtMs(live.latencyMs)})`) : null,
              pr && pr.fixHint ? h("div", { className: "m3d-hint" }, pr.fixHint) : null);
          })) : null,

        // Tab 3: Roles & Security
        tab === "roles" ? h("div", { style: { display: "flex", flexDirection: "column", gap: "10px" } },
          roleMeta.map((rm) => {
            const binding = draft.roles[rm.id];
            const memberById = new Map(draft.members.map((m) => [m.id, m]));
            const addable = draft.members.filter((m) => !binding.candidates.includes(m.id));
            const picked = candPick[rm.id] || (addable[0] ? addable[0].id : "");
            return h("div", { key: rm.id, className: "m3d-card" },
              h("strong", null, rm.title),
              h("div", { className: "m3d-muted", style: { marginBottom: "8px" } }, rm.desc),
              h("div", { className: "m3d-chain" },
                binding.candidates.map((cid, i) => {
                  const m = memberById.get(cid);
                  return h("div", { key: cid, className: "m3d-chain-row" },
                    h("div", { style: { display: "flex", gap: "7px", alignItems: "center" } },
                      h("span", { className: "m3d-badge " + (i === 0 ? "m3d-ok" : "m3d-info") }, i === 0 ? "主力" : `备选${i}`),
                      h("strong", null, m ? m.name : cid),
                      h("span", { className: "m3d-mono m3d-muted" }, m ? m.model : "")),
                    h("div", { style: { display: "flex", gap: "4px" } },
                      h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", disabled: i === 0, onClick: () => updateDraft((d) => { const c = d.roles[rm.id].candidates; [c[i - 1], c[i]] = [c[i], c[i - 1]]; }) }, "↑"),
                      h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", disabled: i === binding.candidates.length - 1, onClick: () => updateDraft((d) => { const c = d.roles[rm.id].candidates; [c[i + 1], c[i]] = [c[i], c[i + 1]]; }) }, "↓"),
                      h("button", { className: "m3d-btn m3d-btn-err m3d-btn-sm", onClick: () => updateDraft((d) => { d.roles[rm.id].candidates.splice(i, 1); }) }, "×")));
                })),
              addable.length > 0 ? h("div", { style: { display: "flex", gap: "8px", alignItems: "center" } },
                h("select", { className: "m3d-select", style: { maxWidth: "280px" }, value: picked, onChange: (e) => setCandPick((p) => ({ ...p, [rm.id]: e.target.value })) },
                  addable.map((m) => h("option", { key: m.id, value: m.id }, `${m.name} (${m.model})`))),
                h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => { if (picked) updateDraft((d) => { if (!d.roles[rm.id].candidates.includes(picked)) d.roles[rm.id].candidates.push(picked); }); } }, "+ 加入候选")) : null,
              rm.id === "reviewer" ? h("div", { className: "m3d-form", style: { marginTop: "10px", paddingTop: "10px", borderTop: ".5px solid var(--dsw-alias-border-l2)" } },
                h("div", { className: "m3d-field" },
                  h("label", null, "高危审查深度（deep: true）"),
                  h("select", { className: "m3d-select", value: binding.deepReviewEffort || "ultra", onChange: (e) => updateDraft((d) => { d.roles.reviewer.deepReviewEffort = e.target.value; }) },
                    EFFORTS.map((lv) => h("option", { key: lv, value: lv }, lv)))),
                h("div", { className: "m3d-field" },
                  h("label", null, "最大审查轮次（防死循环）"),
                  h("input", { className: "m3d-input", type: "number", min: 1, max: 5, value: binding.maxReviewRounds || 2, onChange: (e) => updateDraft((d) => { d.roles.reviewer.maxReviewRounds = Math.min(5, Math.max(1, Number(e.target.value) || 2)); }) }))) : null);
          }),
          h("div", { className: "m3d-card" },
            h("div", { className: "m3d-row-top" },
              h("label", { style: { display: "flex", gap: "8px", alignItems: "center", cursor: "pointer" } },
                h("input", { type: "checkbox", checked: draft.security.redactSecrets, onChange: (e) => updateDraft((d) => { d.security.redactSecrets = e.target.checked; }) }),
                "历史记录落盘与展示时自动脱敏密钥（强烈推荐开启）"),
              h("button", { className: "m3d-btn", disabled: !!busy || !dirty, onClick: save }, busy === "save" ? "保存中…" : "保存配置")),
            h("div", { className: "m3d-muted m3d-mono", style: { marginTop: "6px" } }, "配置文件：" + state.env.configPath))) : null,

        // Tab 4: History
        tab === "history" ? h("div", { style: { display: "flex", flexDirection: "column", gap: "8px" } },
          h("div", { className: "m3d-row-top" },
            h("span", { className: "m3d-muted" }, `共 ${(state.recentRuns || []).length} 条协同记录`),
            h("div", { style: { display: "flex", gap: "6px" } },
              h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: load }, "刷新"),
              h("button", { className: "m3d-btn m3d-btn-err m3d-btn-sm", onClick: clearHistory }, confirmClear ? "确认清空？" : "清空历史"))),
          (state.recentRuns || []).length === 0
            ? h("div", { className: "m3d-card m3d-muted" }, "暂无记录。在 DSH 对话里调用一次军师、执行员或审查员后会自动记录在这里。")
            : (state.recentRuns || []).map((r) =>
                h("div", { key: r.id, className: "m3d-run" + (selectedRunId === r.id ? " on" : ""), onClick: () => openRun(r.id) },
                  h("div", { className: "m3d-row-top", style: { marginBottom: "2px" } },
                    h("div", { style: { display: "flex", gap: "6px", alignItems: "center", flexWrap: "wrap" } },
                      h("span", { className: "m3d-badge m3d-info" }, r.roleLabel),
                      h("span", { className: "m3d-badge " + statusClass(r.verdict || r.status) }, r.verdict || String(r.status).toUpperCase()),
                      h("span", { className: "m3d-mono m3d-muted" }, r.model)),
                    h("span", { className: "m3d-mono m3d-muted" }, `${new Date(r.ts).toLocaleString()} · ${fmtMs(r.durationMs)}`)),
                  h("div", { className: "m3d-muted" }, r.summary))),
          selectedDetail ? h("div", { className: "m3d-card" },
            h("div", { className: "m3d-row-top" },
              h("strong", null, (state.config.security.redactSecrets ? "运行详情（已脱敏）" : "运行详情（未开启脱敏）") + " · " + selectedDetail.roleLabel),
              h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => { setSelectedRunId(null); setSelectedDetail(null); } }, "关闭")),
            h("pre", { className: "m3d-pre" }, selectedDetail.fullOutput || selectedDetail.summary)) : null) : null
      );
    }

    const inject = ["slots"];
    function apply(ctx) {
      ctx.effect(
        () =>
          ctx.slots.inject(
            "settings.section",
            () =>
              ctx.slots.register(
                { name: "settings.section", id: "multi-model-team", order: 7, label: () => "多模型协同" },
                MultiModelSection,
              ),
            "dsh-multi-model-team: settings section",
          ),
        "dsh-multi-model-team: settings section",
      );
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.MultiModelSection = MultiModelSection;
    return module.exports;
  },
});
