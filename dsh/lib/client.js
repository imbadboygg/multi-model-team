/**
 * dsh-multi-model-team v3.1.1 —— DeepSeek Harness 客户端半边：挂载到「设置 → 多模型协同」
 * 使用 DSH 原生 window.__ModuleLoader__ + React + --dsw-alias-* 主题变量（深浅色及皮肤自适应）
 * 支持：本机 CLI 订阅雷达 + 一键网页登录 + 官网 2 步领 Key + 加密密钥仓（免重启）+ 自定义订阅/中转站
 */
window.__ModuleLoader__.load({
  id: "dsh-multi-model-team",
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

    const React = require("react");
    const { createElement: h, useCallback, useEffect, useRef, useState } = React;

    const API = "/dsh-multi-model/api";
    const CSS_TAG = "dsh-multi-model-team/section.css";
    const EFFORTS = ["low", "medium", "high", "xhigh", "max", "ultra", "persistent"];
    const MAX_LOGIN_POLL_MS = 210_000;

    const CSS = [
      ".m3d{max-width:880px;color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:12px;font-size:13px;line-height:1.5}",
      ".m3d-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding-bottom:10px;border-bottom:.5px solid var(--dsw-alias-border-l2)}",
      ".m3d-title{margin:0;font-size:16px;font-weight:600;line-height:24px}",
      ".m3d-sub{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px}",
      ".m3d-tabs{display:flex;gap:6px;flex-wrap:wrap}",
      ".m3d-tab{background:transparent;border:1px solid transparent;border-radius:7px;color:var(--dsw-alias-label-secondary);padding:5px 11px;cursor:pointer;font-size:12.5px}",
      ".m3d-tab:hover{background:rgba(127,127,127,.08);color:var(--dsw-alias-label-primary)}",
      ".m3d-tab.on{background:rgba(127,127,127,.12);border-color:var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary);font-weight:600}",
      ".m3d-btn{background:var(--dsw-alias-brand-primary,#2563eb);color:var(--dsw-alias-label-primary-foreground,#fff);border:none;border-radius:6px;font-size:12.5px;height:29px;padding:0 11px;cursor:pointer;display:inline-flex;align-items:center;gap:5px;text-decoration:none;box-sizing:border-box}",
      ".m3d-btn:disabled{opacity:.5;cursor:default}",
      ".m3d-btn2{background:transparent;border:1px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-primary)}",
      ".m3d-btn-err{background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.25);color:var(--dsw-alias-state-error-primary,#dc2626)}",
      ".m3d-btn-sm{height:24px;padding:0 8px;font-size:11.5px}",
      ".m3d-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(210px,1fr));gap:10px}",
      ".m3d-card{background:rgba(127,127,127,.05);border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;padding:12px}",
      ".m3d-radar{background:rgba(59,130,246,.05);border:.5px solid rgba(59,130,246,.25);border-radius:10px;padding:12px;display:flex;flex-direction:column;gap:9px}",
      ".m3d-subitem{background:rgba(127,127,127,.05);border:.5px solid var(--dsw-alias-border-l2);border-radius:8px;padding:10px;display:flex;flex-direction:column;gap:6px}",
      ".m3d-loginbar{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border-radius:8px;background:rgba(59,130,246,.12);border:.5px solid rgba(59,130,246,.3);font-size:12px}",
      ".m3d-loginbar.ok{background:rgba(16,185,129,.12);border-color:rgba(16,185,129,.3);color:#10b981}",
      ".m3d-loginbar.err{background:rgba(239,68,68,.12);border-color:rgba(239,68,68,.3);color:var(--dsw-alias-state-error-primary,#dc2626)}",
      ".m3d-vault{margin-top:8px;margin-bottom:10px;padding:10px;border-radius:8px;background:rgba(127,127,127,.06);border:.5px solid var(--dsw-alias-border-l2);display:flex;flex-direction:column;gap:8px}",
      ".m3d-vault-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}",
      ".m3d-step{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;background:var(--dsw-alias-brand-primary,#2563eb);color:#fff;font-size:11px;font-weight:700;flex-shrink:0}",
      ".m3d-group{font-size:11.5px;font-weight:600;color:var(--dsw-alias-label-secondary);margin:8px 0 5px}",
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
      ".m3d-input,.m3d-select{background:transparent;border:1px solid var(--dsw-alias-border-l2);border-radius:6px;color:var(--dsw-alias-label-primary);font-size:12.5px;height:28px;padding:0 8px;width:100%;outline:none;box-sizing:border-box}",
      ".m3d-input:focus,.m3d-select:focus{border-color:var(--dsw-alias-brand-primary,#2563eb)}",
      ".m3d-pgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(165px,1fr));gap:7px;margin-bottom:8px}",
      ".m3d-pchip{text-align:left;padding:7px 9px;border-radius:7px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);cursor:pointer;display:flex;flex-direction:column;gap:3px}",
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
        let el = document.getElementById(CSS_TAG);
        if (!el) {
          el = document.createElement("style");
          el.id = CSS_TAG;
          document.head.appendChild(el);
        }
        el.textContent = CSS;
      }, []);
    }

    function safeHttpsUrl(url) {
      if (typeof url !== "string" || !/^https:\/\/[^\s"'<>]+$/i.test(url)) return null;
      try {
        const u = new URL(url);
        return u.protocol === "https:" && !u.username && !u.password ? u.href : null;
      } catch {
        return null;
      }
    }

    async function apiJson(path, options, timeoutMs) {
      const controller = timeoutMs && timeoutMs > 0 ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), timeoutMs) : undefined;
      try {
        const res = await fetch(API + path, {
          headers: { "Content-Type": "application/json" },
          ...options,
          ...(controller ? { signal: controller.signal } : {}),
        });
        const data = await res.json().catch(() => ({ ok: false, error: `HTTP ${res.status}` }));
        if (!res.ok || data.ok === false) {
          throw new Error(data.error || `请求失败 (HTTP ${res.status})`);
        }
        return data;
      } finally {
        if (timer !== undefined) window.clearTimeout(timer);
      }
    }

    async function copyToClipboard(text) {
      try {
        await navigator.clipboard.writeText(text);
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
          return ok;
        } catch {
          return false;
        }
      }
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
      const [discovery, setDiscovery] = useState(null);
      const [cliLogin, setCliLogin] = useState(null);
      const [tab, setTab] = useState("overview");
      const [busy, setBusy] = useState("");
      const [msg, setMsg] = useState(null);
      const [pendingPreset, setPendingPreset] = useState(null);
      const [confirmClear, setConfirmClear] = useState(false);
      const [probeMap, setProbeMap] = useState({});
      const [selectedRunId, setSelectedRunId] = useState(null);
      const [selectedDetail, setSelectedDetail] = useState(null);
      const [newProv, setNewProv] = useState("zhipu-coding");
      const [newName, setNewName] = useState("智谱 GLM Coding Plan");
      const [newModel, setNewModel] = useState("glm-4.7");
      const [newEffort, setNewEffort] = useState("high");
      const [vaultInput, setVaultInput] = useState("");
      const [showRelay, setShowRelay] = useState(false);
      const [relayForm, setRelayForm] = useState({
        label: "", id: "", adapter: "openai-chat", baseUrl: "", defaultModel: "", credentialEnv: "", secretValue: "",
      });
      const [candPick, setCandPick] = useState({});

      const pollTimerRef = useRef(null);
      const pollDeadlineRef = useRef(0);
      const loginStatusRef = useRef(null);

      useEffect(() => { loginStatusRef.current = cliLogin; }, [cliLogin]);

      const stopPoll = useCallback(() => {
        if (pollTimerRef.current !== null) {
          window.clearTimeout(pollTimerRef.current);
          pollTimerRef.current = null;
        }
      }, []);

      const applyLoaded = useCallback((nextState) => {
        setState(nextState);
        const disk = nextState.diskConfig || nextState.config;
        setDraft(JSON.parse(JSON.stringify(disk)));
      }, []);

      // 仅合并实时环境、厂商、历史状态，绝不覆盖用户正在编辑的草稿配置
      const mergeLiveState = useCallback((nextState) => {
        if (!nextState) return;
        setState((prev) => {
          if (!prev) return nextState;
          return {
            ...prev,
            env: nextState.env,
            providers: nextState.providers,
            presets: nextState.presets,
            recentRuns: nextState.recentRuns,
            lastHealthCheck: nextState.lastHealthCheck,
          };
        });
      }, []);

      const scanSubscriptions = useCallback(async (silent = false) => {
        if (!silent) setBusy("scan");
        try {
          const data = await apiJson("/discover", { method: "POST", body: "{}" }, 10_000);
          if (data.discovery) setDiscovery(data.discovery);
          if (data.state) mergeLiveState(data.state);
          if (!silent) setMsg({ err: false, text: "已完成本机订阅与本地模型扫描" });
        } catch (e) {
          if (!silent) setMsg({ err: true, text: String(e.message || e) });
        } finally {
          if (!silent) setBusy("");
        }
      }, [mergeLiveState]);

      const load = useCallback(async () => {
        setBusy("load");
        try {
          const data = await apiJson("/state", { method: "GET" });
          applyLoaded(data.state);
          setMsg(null);
          void scanSubscriptions(true);
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      }, [applyLoaded, scanSubscriptions]);

      const pollLoginStatus = useCallback(async () => {
        pollTimerRef.current = null;
        const prevStatus = loginStatusRef.current?.status;
        const remaining = prevStatus === "running"
          ? Math.max(1000, Math.min(15_000, pollDeadlineRef.current - Date.now()))
          : 15_000;
        try {
          const data = await apiJson("/cli-login-status", { method: "POST", body: "{}" }, remaining);
          if (data.login) setCliLogin(data.login);
          if (data.discovery) setDiscovery(data.discovery);
          if (data.state) mergeLiveState(data.state);
          if (data.login?.status === "running") {
            if (Date.now() >= pollDeadlineRef.current) {
              setCliLogin((cur) => cur ? { ...cur, status: "failed", message: "等待登录超时，如已完成授权请点「扫描本机订阅」刷新。" } : cur);
            } else {
              pollTimerRef.current = window.setTimeout(() => { void pollLoginStatus(); }, 1500);
            }
          } else if (prevStatus === "running" && data.login?.status === "succeeded") {
            setMsg({ err: false, text: "登录成功！订阅状态已自动刷新为已就绪" });
          } else if (prevStatus === "running" && data.login?.status === "failed") {
            setMsg({ err: true, text: data.login?.message || "登录未完成" });
          }
        } catch {
          if (prevStatus === "running") {
            setCliLogin((cur) => cur ? { ...cur, status: "failed", message: "查询登录状态中断，请点「扫描本机订阅」确认结果。" } : cur);
          }
        }
      }, [mergeLiveState]);

      useEffect(() => {
        load();
        const onFocus = () => {
          if (loginStatusRef.current?.status === "opened_terminal") {
            void pollLoginStatus();
          }
        };
        window.addEventListener("focus", onFocus);
        return () => {
          stopPoll();
          window.removeEventListener("focus", onFocus);
        };
      }, [load, pollLoginStatus, stopPoll]);

      const dirty = Boolean(state && draft && JSON.stringify(draft) !== JSON.stringify(state.diskConfig || state.config));

      const startCliLogin = async (providerId) => {
        setBusy("login:" + providerId);
        try {
          const data = await apiJson("/cli-login", {
            method: "POST",
            body: JSON.stringify({ providerId }),
          }, 15_000);
          if (data.login) setCliLogin(data.login);
          if (data.state) mergeLiveState(data.state);
          if (data.login?.status === "running") {
            stopPoll();
            pollDeadlineRef.current = Date.now() + MAX_LOGIN_POLL_MS;
            pollTimerRef.current = window.setTimeout(() => { void pollLoginStatus(); }, 1500);
            setMsg({ err: false, text: "已拉起官方网页登录，完成浏览器授权后将自动变绿灯…" });
          } else if (data.login?.status === "opened_terminal") {
            setMsg({ err: false, text: data.login.message });
          } else if (data.login?.status === "succeeded") {
            void scanSubscriptions(true);
            setMsg({ err: false, text: "登录成功！" });
          } else if (data.login?.status === "failed") {
            setMsg({ err: true, text: data.login.message || "无法启动登录" });
          }
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const saveVaultSecret = async (envName) => {
        const val = vaultInput.trim();
        if (!val) {
          setMsg({ err: true, text: "请先粘贴有效密钥" });
          return;
        }
        setBusy("vault");
        try {
          const data = await apiJson("/secret", {
            method: "POST",
            body: JSON.stringify({ envName, value: val }),
          });
          setVaultInput("");
          if (data.state) mergeLiveState(data.state);
          void scanSubscriptions(true);
          setMsg({ err: false, text: `${envName} 已加密存入本机密钥仓，无需重启立即生效` });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const deleteVaultSecret = async (envName) => {
        setBusy("vault");
        try {
          const data = await apiJson("/secret", {
            method: "DELETE",
            body: JSON.stringify({ envName }),
          });
          if (data.state) mergeLiveState(data.state);
          void scanSubscriptions(true);
          setMsg({ err: false, text: `已从本机密钥仓清除 ${envName}` });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const saveCustomRelay = async () => {
        const label = relayForm.label.trim();
        const baseUrl = relayForm.baseUrl.trim();
        const defaultModel = relayForm.defaultModel.trim();
        if (!label || !baseUrl || !defaultModel) {
          setMsg({ err: true, text: "名称、端点地址和默认模型不能为空" });
          return;
        }
        const rawId = relayForm.id.trim() || label.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-+|-+$/g, "") || `sub-${Date.now().toString(36)}`;
        const rawEnv = relayForm.credentialEnv.trim().toUpperCase();
        const secretValue = relayForm.secretValue.trim();
        const autoEnv = `M3T_RELAY_${rawId.toUpperCase().replace(/[^A-Z0-9]+/g, "_")}_API_KEY`;
        const credentialEnv = rawEnv || (secretValue ? autoEnv : "");
        const payload = {
          id: rawId,
          label,
          category: "subscription",
          adapter: relayForm.adapter === "anthropic-messages" ? "anthropic-messages" : "openai-chat",
          baseUrl,
          defaultModel,
          createOnly: true,
          ...(credentialEnv ? { credentialEnv } : { apiKeyRequired: false }),
          ...(secretValue ? { secretValue } : {}),
        };
        setBusy("relay");
        try {
          const data = await apiJson("/provider", { method: "POST", body: JSON.stringify(payload) });
          setRelayForm({ label: "", id: "", adapter: "openai-chat", baseUrl: "", defaultModel: "", credentialEnv: "", secretValue: "" });
          setShowRelay(false);
          if (data.state) mergeLiveState(data.state);
          if (data.providerId) {
            setNewProv(data.providerId);
            setNewName(label);
            setNewModel(defaultModel);
          }
          setMsg({ err: false, text: "已保存自定义订阅/中转站（密钥仅存加密仓，未写入 JSON）" });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

      const deleteCustomRelay = async (id) => {
        setBusy("relay");
        try {
          const data = await apiJson("/provider", { method: "DELETE", body: JSON.stringify({ id }) });
          if (data.state) mergeLiveState(data.state);
          setNewProv("zhipu-coding");
          setMsg({ err: false, text: `已移除自定义中转站 ${id}` });
        } catch (e) {
          setMsg({ err: true, text: String(e.message || e) });
        } finally {
          setBusy("");
        }
      };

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
          void scanSubscriptions(true);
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
          void scanSubscriptions(true);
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

      const handleCopy = async (text, label) => {
        const ok = await copyToClipboard(text);
        setMsg({ err: !ok, text: ok ? `已复制${label || "内容"}：${text}` : `请手动复制：${text}` });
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

      const addProviderToDraft = (spec, nameOverride, modelOverride, effortOverride) => {
        if (!spec) return;
        if (draft.members.length >= 20) {
          setMsg({ err: true, text: "最多支持 20 个 AI 成员" });
          return;
        }
        const base = spec.id.replace(/[^a-z0-9-]/gi, "-").toLowerCase();
        const used = new Set(draft.members.map((m) => m.id));
        let idx = 1;
        while (used.has(`${base}-${idx}`)) idx += 1;
        const m = {
          id: `${base}-${idx}`,
          name: (nameOverride || "").trim() || spec.label,
          providerId: spec.id,
          model: (modelOverride || "").trim() || spec.defaultModel,
          timeoutSec: 0,
          enabled: true,
        };
        if (spec.supportsEffort) m.effort = effortOverride || "high";
        updateDraft((d) => { d.members.push(m); });
        setMsg({ err: false, text: `已添加「${m.name}」，请点右上角「保存配置」生效` });
      };

      const secretSourceBadge = (envName) => {
        if (!envName) return null;
        const src = state.env.secretSources?.[envName] || (state.env.detectedCredentials?.[envName] ? "env" : "none");
        if (src === "env") return h("span", { className: "m3d-badge m3d-ok m3d-mono" }, "ENV ✓");
        if (src === "vault") return h("span", { className: "m3d-badge m3d-ok" }, "🔒 密钥仓 ✓");
        return h("span", { className: "m3d-badge m3d-warn" }, "待配凭据");
      };

      const renderLoginBanner = () => {
        if (!cliLogin || cliLogin.status === "idle") return null;
        const cls = cliLogin.status === "succeeded" ? " ok" : cliLogin.status === "failed" ? " err" : "";
        const authUrl = safeHttpsUrl(cliLogin.verificationUrl);
        return h("div", { className: "m3d-loginbar" + cls },
          h("span", null, cliLogin.message),
          h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
            authUrl ? h("a", { className: "m3d-btn m3d-btn-sm", href: authUrl, target: "_blank", rel: "noopener noreferrer" }, "🔗 打开官方授权页 ↗") : null,
            authUrl ? h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => handleCopy(authUrl, "授权链接") }, "复制链接") : null,
            cliLogin.status !== "running" ? h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => { stopPoll(); setCliLogin(null); } }, "×") : null));
      };

      const cliItems = discovery?.cliSubscriptions || [
        {
          providerId: "codex-cli", label: "Codex CLI", installed: Boolean(state.env.codexPath),
          loggedIn: Boolean(state.env.codexLoggedIn), loginCommand: "codex login",
          alreadyInMembers: draft.members.some((m) => m.providerId === "codex-cli"),
        },
        {
          providerId: "claude-code", label: "Claude Code", installed: Boolean(state.env.claudePath),
          loggedIn: Boolean(state.env.claudeLoggedIn), loginCommand: "claude auth login",
          alreadyInMembers: draft.members.some((m) => m.providerId === "claude-code" && !/^deepseek/i.test(m.model)),
        },
        {
          providerId: "gemini-cli", label: "Gemini CLI", installed: Boolean(state.env.geminiPath),
          loggedIn: Boolean(state.env.geminiLoggedIn), loginCommand: "gemini",
          alreadyInMembers: draft.members.some((m) => m.providerId === "gemini-cli"),
        },
      ];
      const localItems = (discovery?.localServices || []).filter((l) => l.reachable);
      const vaultLabel = state.env.vaultBackend === "windows-dpapi" ? "Windows DPAPI 加密仓" : "AES-256-GCM 0600 加密仓";
      const geminiConsoleUrl = safeHttpsUrl(providerMap.get("gemini-api")?.keyConsoleUrl);

      const subProviders = providers.filter((p) => p.category === "cli" || p.category === "subscription" || p.source === "local");
      const cloudProviders = providers.filter((p) => p.source !== "local" && (p.category === "cloud-cn" || p.category === "cloud-global"));
      const localProviders = providers.filter((p) => p.source !== "local" && (p.category === "local" || p.category === "manual"));

      const renderProviderChip = (p) => {
        const cliReady =
          (p.id === "codex-cli" && Boolean(state.env.codexPath) && state.env.codexLoggedIn) ||
          (p.id === "claude-code" && Boolean(state.env.claudePath) && state.env.claudeLoggedIn) ||
          (p.id === "gemini-cli" && Boolean(state.env.geminiPath) && state.env.geminiLoggedIn);
        return h("button", {
          key: p.id,
          className: "m3d-pchip" + (selectedProv && p.id === selectedProv.id ? " on" : ""),
          onClick: () => { setNewProv(p.id); setNewName(p.label); setNewModel(p.defaultModel); setVaultInput(""); },
        },
        h("div", { style: { display: "flex", justifyContent: "space-between", alignItems: "center", gap: "4px" } },
          h("span", { style: { fontWeight: 600, fontSize: "12px" } }, p.label),
          p.credentialEnv ? secretSourceBadge(p.credentialEnv) : cliReady ? h("span", { className: "m3d-badge m3d-ok" }, "CLI ✓") : null),
        h("div", { className: "m3d-muted m3d-mono", style: { fontSize: "11px" } }, p.credentialEnv || p.adapter));
      };

      const renderSelectedCredentialBox = () => {
        if (!selectedProv) return null;
        const consoleUrl = safeHttpsUrl(selectedProv.keyConsoleUrl);
        if (!selectedProv.credentialEnv) {
          if (!selectedProv.loginCommand) return null;
          const isCliId = selectedProv.id === "codex-cli" || selectedProv.id === "claude-code" || selectedProv.id === "gemini-cli";
          return h("div", { className: "m3d-vault" },
            h("div", { className: "m3d-vault-row", style: { justifyContent: "space-between" } },
              h("span", { className: "m3d-muted" }, "直接使用官方 CLI 会员登录态，无需 API Key：", h("code", { className: "m3d-mono" }, selectedProv.loginCommand)),
              h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
                isCliId ? h("button", {
                  className: "m3d-btn m3d-btn-sm",
                  disabled: Boolean(busy) || cliLogin?.status === "running",
                  onClick: () => startCliLogin(selectedProv.id),
                }, selectedProv.id === "gemini-cli" ? "🔑 打开终端登录" : "🔑 一键网页登录") : null,
                consoleUrl ? h("a", { className: "m3d-btn m3d-btn2 m3d-btn-sm", href: consoleUrl, target: "_blank", rel: "noopener noreferrer" }, "🔗 1. 去官网领 Key ↗") : null,
                h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => handleCopy(selectedProv.loginCommand, "登录命令") }, "复制命令"))));
        }
        const envName = selectedProv.credentialEnv;
        const src = state.env.secretSources?.[envName] || (state.env.detectedCredentials?.[envName] ? "env" : "none");
        return h("div", { className: "m3d-vault" },
          h("div", { className: "m3d-vault-row", style: { justifyContent: "space-between" } },
            h("span", { className: "m3d-muted" }, h("strong", null, envName), " ", secretSourceBadge(envName), selectedProv.baseUrl ? h("span", { className: "m3d-mono" }, " · " + selectedProv.baseUrl) : null),
            h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
              consoleUrl ? h("a", { className: "m3d-btn m3d-btn2 m3d-btn-sm", href: consoleUrl, target: "_blank", rel: "noopener noreferrer" }, "🔗 1. 去官网领 Key ↗") : null,
              consoleUrl ? h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => handleCopy(consoleUrl, "官网地址") }, "复制网址") : null,
              src === "vault" ? h("button", { className: "m3d-btn m3d-btn-err m3d-btn-sm", disabled: !!busy, onClick: () => deleteVaultSecret(envName) }, "清除密钥仓") : null)),
          h("div", { className: "m3d-vault-row" },
            h("span", { className: "m3d-step" }, "2"),
            h("input", {
              className: "m3d-input m3d-mono",
              style: { flex: 1, minWidth: "200px" },
              type: "password",
              autoComplete: "off",
              value: vaultInput,
              onChange: (e) => setVaultInput(e.target.value),
              placeholder: `把领到的 ${envName} 粘贴到这里（加密存入本机密钥仓，免重启立即生效）`,
            }),
            h("button", { className: "m3d-btn m3d-btn-sm", disabled: !!busy, onClick: () => saveVaultSecret(envName) }, "🔒 存入本机密钥仓（免重启）")));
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
            h("h3", { className: "m3d-title" }, "多模型协同团队（DSH 原生版 v3.1.1）"),
            h("p", { className: "m3d-sub" }, `DSH 总管 + 自由 AI 成员池（${providers.length} 个内置/本地厂商 · 支持官方 CLI 一键登录与加密密钥仓免重启）`)),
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

        // Tab 1: Overview & Subscription Radar
        tab === "overview" ? h("div", { style: { display: "flex", flexDirection: "column", gap: "12px" } },
          // 本机订阅扫描雷达
          h("div", { className: "m3d-radar" },
            h("div", { className: "m3d-row-top", style: { marginBottom: 0 } },
              h("div", { style: { display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" } },
                h("strong", null, "⚡ 本机 CLI 与本地模型扫描（一键登录 / 零配置接入）"),
                h("span", { className: "m3d-badge m3d-info" }, "🔒 " + vaultLabel)),
              h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", disabled: !!busy, onClick: () => scanSubscriptions(false) }, busy === "scan" ? "扫描中…" : "扫描本机订阅")),
            h("div", { className: "m3d-grid" },
              cliItems.map((c) => {
                const badge = c.installed && c.loggedIn
                  ? h("span", { className: "m3d-badge m3d-ok" }, "● 已就绪")
                  : c.installed
                    ? h("span", { className: "m3d-badge m3d-warn" }, "◐ 已安装 · 未登录")
                    : h("span", { className: "m3d-badge m3d-err" }, "○ 未安装");
                let note = "";
                if (c.providerId === "claude-code" && c.installed && !c.loggedIn && state.env.claudeUsesDeepSeek) {
                  note = "已检测到 claude.cmd（当前仅桥接 DeepSeek，未登录官方 Claude）。";
                } else if (c.providerId === "gemini-cli" && c.installed && !c.loggedIn) {
                  note = "企业版可点终端登录（输 /auth）；个人账号推荐直接配 GEMINI_API_KEY。";
                }
                const isRunningThis = cliLogin?.status === "running" && cliLogin.providerId === c.providerId;
                return h("div", { key: c.providerId, className: "m3d-subitem" },
                  h("div", { className: "m3d-row-top", style: { marginBottom: 0 } }, h("strong", null, c.label), badge),
                  note ? h("div", { className: "m3d-muted", style: { fontSize: "11.5px" } }, note) : null,
                  h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" } },
                    c.alreadyInMembers
                      ? h("span", { className: "m3d-badge m3d-info" }, "已在成员池")
                      : (c.installed && c.loggedIn ? h("button", { className: "m3d-btn m3d-btn-sm", onClick: () => addProviderToDraft(providerMap.get(c.providerId)) }, "+ 一键加入") : null),
                    !c.loggedIn && c.installed ? h("button", {
                      className: "m3d-btn m3d-btn-sm",
                      disabled: Boolean(busy) || cliLogin?.status === "running",
                      onClick: () => startCliLogin(c.providerId),
                    }, isRunningThis ? "等待浏览器登录…" : c.providerId === "gemini-cli" ? "🔑 打开终端登录" : "🔑 一键网页登录") : null,
                    !c.loggedIn && c.providerId === "gemini-cli" && geminiConsoleUrl
                      ? h("a", { className: "m3d-btn m3d-btn2 m3d-btn-sm", href: geminiConsoleUrl, target: "_blank", rel: "noopener noreferrer" }, "🔗 官网领免费 Key ↗")
                      : null,
                    !c.loggedIn && c.providerId === "gemini-cli"
                      ? h("button", {
                          className: "m3d-btn m3d-btn2 m3d-btn-sm",
                          onClick: () => {
                            const gs = providerMap.get("gemini-api");
                            if (gs) { setNewProv(gs.id); setNewName(gs.label); setNewModel(gs.defaultModel); }
                            setTab("members");
                          },
                        }, "去填 GEMINI_API_KEY")
                      : null,
                    !c.loggedIn && c.providerId !== "gemini-cli"
                      ? h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => handleCopy(c.loginCommand, "登录命令") }, "复制命令")
                      : null));
              }),
              localItems.map((l) =>
                h("div", { key: l.providerId, className: "m3d-subitem" },
                  h("div", { className: "m3d-row-top", style: { marginBottom: 0 } },
                    h("strong", null, l.label),
                    h("span", { className: "m3d-badge m3d-ok" }, `● ${l.models.length} 个本地模型`)),
                  h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap", alignItems: "center" } },
                    l.alreadyInMembers
                      ? h("span", { className: "m3d-badge m3d-info" }, "已在成员池")
                      : h("button", { className: "m3d-btn m3d-btn-sm", onClick: () => addProviderToDraft(providerMap.get(l.providerId), l.label, l.models[0]) }, "+ 一键加入"),
                    l.models[0] ? h("span", { className: "m3d-mono m3d-muted" }, l.models[0]) : null)))),
            renderLoginBanner()),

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
          h("div", { className: "m3d-banner" }, "安全红线：密钥仅存于本机加密密钥仓或环境变量，绝不写入 config.json，也不会通过工具暴露给大模型。"),
          h("div", { className: "m3d-card" },
            h("div", { className: "m3d-row-top" },
              h("strong", null, `添加新的 AI 成员（${providers.length} 个厂商 · 订阅套餐优先 · 免配环境变量）`),
              h("div", { style: { display: "flex", gap: "6px", flexWrap: "wrap" } },
                selectedProv?.source === "local" ? h("button", { className: "m3d-btn m3d-btn-err m3d-btn-sm", disabled: !!busy, onClick: () => deleteCustomRelay(selectedProv.id) }, "删除该自定义中转") : null,
                h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => setShowRelay((v) => !v) }, showRelay ? "收起中转表单" : "+ 添加自定义订阅 / 中转站"))),
            h("div", { className: "m3d-group" }, "⭐ 订阅套餐与 CLI 会员"),
            h("div", { className: "m3d-pgrid" }, subProviders.map(renderProviderChip)),
            h("div", { className: "m3d-group" }, "☁️ 云端 API"),
            h("div", { className: "m3d-pgrid" }, cloudProviders.map(renderProviderChip)),
            h("div", { className: "m3d-group" }, "💻 本地免费与手动接力"),
            h("div", { className: "m3d-pgrid" }, localProviders.map(renderProviderChip)),
            renderSelectedCredentialBox(),
            renderLoginBanner(),
            showRelay ? h("div", { className: "m3d-vault" },
              h("div", { className: "m3d-row-top", style: { marginBottom: 0 } },
                h("strong", null, "添加自定义订阅 / Coding Plan / 中转站（密钥独立存加密仓）"),
                h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", onClick: () => setShowRelay(false) }, "×")),
              h("div", { className: "m3d-form" },
                h("div", { className: "m3d-field" }, h("label", null, "订阅名称"), h("input", { className: "m3d-input", value: relayForm.label, onChange: (e) => setRelayForm((f) => ({ ...f, label: e.target.value })), placeholder: "例如：我的 Coding 中转" })),
                h("div", { className: "m3d-field" }, h("label", null, "唯一 ID（可留空自动生成）"), h("input", { className: "m3d-input m3d-mono", value: relayForm.id, onChange: (e) => setRelayForm((f) => ({ ...f, id: e.target.value })), placeholder: "my-coding-plan" })),
                h("div", { className: "m3d-field" }, h("label", null, "接口协议"),
                  h("select", { className: "m3d-select", value: relayForm.adapter, onChange: (e) => setRelayForm((f) => ({ ...f, adapter: e.target.value })) },
                    h("option", { value: "openai-chat" }, "OpenAI 兼容 (/chat/completions)"),
                    h("option", { value: "anthropic-messages" }, "Anthropic 兼容 (/v1/messages)"))),
                h("div", { className: "m3d-field" }, h("label", null, "Base URL（https:// 或 127.0.0.1）"), h("input", { className: "m3d-input m3d-mono", value: relayForm.baseUrl, onChange: (e) => setRelayForm((f) => ({ ...f, baseUrl: e.target.value })), placeholder: "https://api.example.com/v1" })),
                h("div", { className: "m3d-field" }, h("label", null, "默认模型名"), h("input", { className: "m3d-input m3d-mono", value: relayForm.defaultModel, onChange: (e) => setRelayForm((f) => ({ ...f, defaultModel: e.target.value })), placeholder: "qwen3-coder-plus" })),
                h("div", { className: "m3d-field" }, h("label", null, "凭据变量名（留空自动生成 M3T_RELAY_*）"), h("input", { className: "m3d-input m3d-mono", value: relayForm.credentialEnv, onChange: (e) => setRelayForm((f) => ({ ...f, credentialEnv: e.target.value })), placeholder: "M3T_RELAY_MY_SUB_API_KEY" }))),
              h("div", { className: "m3d-vault-row" },
                h("input", { className: "m3d-input m3d-mono", style: { flex: 1, minWidth: "200px" }, type: "password", autoComplete: "off", value: relayForm.secretValue, onChange: (e) => setRelayForm((f) => ({ ...f, secretValue: e.target.value })), placeholder: "可选：直接粘贴订阅密钥（仅存加密密钥仓，绝不写进 JSON）" }),
                h("button", { className: "m3d-btn m3d-btn-sm", disabled: !!busy, onClick: saveCustomRelay }, "保存自定义中转"))) : null,
            h("div", { className: "m3d-form", style: { marginTop: "8px" } },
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
                h("button", { className: "m3d-btn", onClick: () => addProviderToDraft(selectedProv, newName, newModel, newEffort) }, "+ 添加到成员池")))),

          draft.members.map((m) => {
            const spec = providerMap.get(m.providerId);
            const pr = memberProbeMap.get(m.id);
            const live = probeMap[m.id];
            const patchMember = (mutator) => updateDraft((d) => {
              const target = d.members.find((x) => x.id === m.id);
              if (target) mutator(target);
            });
            return h("div", { key: m.id, className: "m3d-card", style: { opacity: m.enabled ? 1 : 0.65 } },
              h("div", { className: "m3d-row-top" },
                h("div", { style: { display: "flex", gap: "7px", alignItems: "center", flexWrap: "wrap" } },
                  h("strong", null, m.name),
                  h("span", { className: "m3d-badge m3d-info m3d-mono" }, m.id),
                  pr ? h("span", { className: "m3d-badge " + statusClass(pr.status) }, pr.status === "ready" ? "已就绪" : pr.status === "degraded" ? "降级" : "未就绪") : null,
                  pr && pr.credentialEnv ? secretSourceBadge(pr.credentialEnv) : null),
                h("div", { style: { display: "flex", gap: "6px", alignItems: "center" } },
                  h("label", { style: { display: "flex", gap: "4px", alignItems: "center", fontSize: "12px", cursor: "pointer" } },
                    h("input", { type: "checkbox", checked: m.enabled, onChange: (e) => patchMember((t) => { t.enabled = e.target.checked; }) }), "启用"),
                  h("button", { className: "m3d-btn m3d-btn2 m3d-btn-sm", disabled: !!busy, onClick: () => probeMember(m.id) }, busy === "probe:" + m.id ? "测中…" : "单测"),
                  h("button", {
                    className: "m3d-btn m3d-btn-err m3d-btn-sm",
                    onClick: () => updateDraft((d) => {
                      d.members = d.members.filter((x) => x.id !== m.id);
                      for (const r of ["advisor", "worker", "reviewer"]) {
                        d.roles[r].candidates = d.roles[r].candidates.filter((x) => x !== m.id);
                      }
                    }),
                  }, "移除"))),
              h("div", { className: "m3d-form" },
                h("div", { className: "m3d-field" },
                  h("label", null, "成员名称"),
                  h("input", { className: "m3d-input", value: m.name, onChange: (e) => patchMember((t) => { t.name = e.target.value; }) })),
                h("div", { className: "m3d-field" },
                  h("label", null, "模型名"),
                  h("input", { className: "m3d-input m3d-mono", value: m.model, onChange: (e) => patchMember((t) => { t.model = e.target.value; }) })),
                spec && spec.supportsEffort ? h("div", { className: "m3d-field" },
                  h("label", null, "推理深度"),
                  h("select", { className: "m3d-select", value: m.effort || "high", onChange: (e) => patchMember((t) => { t.effort = e.target.value; }) },
                    EFFORTS.map((lv) => h("option", { key: lv, value: lv }, lv)))) : null,
                h("div", { className: "m3d-field" },
                  h("label", null, "超时秒数（0=不限时）"),
                  h("input", { className: "m3d-input", type: "number", min: 0, step: 60, value: m.timeoutSec, onChange: (e) => patchMember((t) => { t.timeoutSec = Math.max(0, Number(e.target.value) || 0); }) }))),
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
