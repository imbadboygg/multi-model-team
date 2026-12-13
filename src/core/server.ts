import { existsSync, readFileSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import type { DashboardState, HealthCheckResult, RunRecord } from "../shared/types.js";
import {
  applyTeamPreset,
  deepSeekModeSchema,
  gptModeSchema,
  memberIdSchema,
  effortSchema,
  loadConfig,
  loadConfigBundle,
  modelSchema,
  resolveDataDir,
  saveConfig,
  timeoutSchema,
} from "./config.js";
import { discoverLocalSubscriptions, probeEnvironment } from "./envprobe.js";
import { probeSingleMember, runHealthCheck } from "./health.js";
import { askDeepSeek, runAdvisor, runGptReview, runGptWorker, runReviewer, runWorker } from "./providers/engine.js";
import { loadProviderCatalog, presetSchema, TEAM_PRESETS } from "./providers/catalog.js";
import { redactSecrets, redactStructured } from "./security.js";
import { getVaultBackendInfo } from "./secrets.js";
import { clearHistory, getRunDetail, listRuns } from "./store.js";
import { ensureCodexDashboard } from "../codex/dashboard-server.js";

export type HostMode = "antigravity" | "codex";

export function resolveHostMode(env: NodeJS.ProcessEnv = process.env): HostMode {
  return env.M3T_HOST?.trim().toLowerCase() === "codex" ? "codex" : "antigravity";
}

export function resolveRecursionDepth(env: NodeJS.ProcessEnv = process.env): number {
  const n = Number.parseInt(env.M3T_DEPTH ?? "0", 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

export function resolveHostTimeoutCap(hostMode: HostMode, env: NodeJS.ProcessEnv = process.env): number | undefined {
  if (hostMode !== "codex") return undefined;
  const raw = Number.parseInt(env.M3T_HOST_TIMEOUT_CAP_SEC ?? "3300", 10);
  return Number.isFinite(raw) && raw > 0 ? raw : 3300;
}

export function clampTimeoutForHost(
  requested: number | undefined,
  memberDefault: number | undefined,
  hostMode: HostMode,
  env: NodeJS.ProcessEnv = process.env,
): number | undefined {
  const cap = resolveHostTimeoutCap(hostMode, env);
  if (!cap) return requested;
  const base = requested ?? memberDefault ?? 0;
  if (base <= 0 || base > cap) return cap;
  return base;
}

const filename = fileURLToPath(import.meta.url);
export const DASHBOARD_RESOURCE = {
  uri: "ui://multi-model-team/dashboard.html",
  mimeType: "text/html;profile=mcp-app",
  _meta: { ui: { prefersBorder: false } },
};
export const DASHBOARD_META = {
  ui: { resourceUri: DASHBOARD_RESOURCE.uri },
  "com.google.antigravity/ui": {
    entrypoints: [
      { type: "aux_pane", title: "多模型协同" },
      { type: "global", title: "多模型协同" },
    ],
  },
};
export const APP_ONLY_META = { ui: { visibility: ["app"] } };

function dashboardHtml() {
  for (const file of [process.env.M3T_APP_HTML, join(dirname(filename), "dashboard.html")]) {
    if (!file) continue;
    try { return readFileSync(file, "utf8"); } catch { /* Try the bundled dashboard next. */ }
  }
  return '<!doctype html><meta charset="utf-8"><p>三模型协同面板尚未构建，请运行 npm run build:ui。</p>';
}

export function getTeamStatus(dataDir = resolveDataDir()) {
  const bundle = loadConfigBundle(dataDir);
  const providers = loadProviderCatalog(dataDir);
  return { ...bundle, providers, presets: TEAM_PRESETS, env: probeEnvironment(bundle.config, dataDir, providers) };
}

function summary({ env }: Pick<DashboardState, "env">) {
  return Object.values(env.roles).map(role =>
    role.roleId + " " + (role.activeMemberName ?? "无可用成员") + "（" + role.capabilityMode + "）"
  ).join(" · ");
}

// Cover SDK-generated validation errors as well as successful tool results.
class TeamServer extends McpServer {
  private readonly dir: string;
  constructor(dir: string) {
    super({ name: "multi-model-team", version: "3.1.0" });
    this.dir = dir;
  }

  override connect(transport: Transport) {
    const send = transport.send.bind(transport);
    transport.send = (message, options) => {
      if ("result" in message && ("content" in message.result || "structuredContent" in message.result)) {
        try {
          getVaultBackendInfo(this.dir);
          message = { ...message, result: redactStructured(message.result) };
        } catch {
          message = { ...message, result: reply("无法安全读取凭据库", {}, true) };
        }
      }
      return send(message, options);
    };
    return super.connect(transport);
  }
}

function reply(text: string, data: object, isError = false): CallToolResult {
  return { content: [{ type: "text", text }], structuredContent: { ...data }, ...(isError && { isError }) };
}

function runReply(result: { record: RunRecord; output: string }) {
  return reply(result.output, result, ["error", "timeout"].includes(result.record.status));
}

export function createServer(
  dataDir = resolveDataDir(),
  opts: { hostMode?: HostMode; depth?: number; env?: NodeJS.ProcessEnv } = {},
): McpServer {
  const envVars = opts.env ?? process.env;
  const hostMode = opts.hostMode ?? resolveHostMode(envVars);
  const depth = opts.depth ?? resolveRecursionDepth(envVars);
  const isCodexHost = hostMode === "codex";
  const server = new TeamServer(dataDir);
  let lastHealthCheck: HealthCheckResult | undefined;
  const settings = () => ({ config: loadConfig(dataDir), dataDir, providers: loadProviderCatalog(dataDir) });
  const state = (): DashboardState => {
    const status = getTeamStatus(dataDir);
    return { ...status, recentRuns: listRuns(dataDir, 50, status.config.security.redactSecrets), lastHealthCheck };
  };

  const guardRecursion = (): CallToolResult | undefined => {
    if (depth >= 1) {
      return reply(
        "已触发递归深度保护（M3T_DEPTH=" + depth + "）：当前进程属于被委派的子代理，禁止再次调用多模型协同工具。",
        { blockedByRecursionGuard: true, depth },
        true,
      );
    }
    return undefined;
  };

  const withHostBudget = <T extends { timeoutSec?: number }>(args: T) => {
    const cap = resolveHostTimeoutCap(hostMode, envVars);
    if (!cap) return args;
    return { ...args, deadlineMs: Date.now() + cap * 1000 };
  };

  if (!isCodexHost) {
    const { uri, ...metadata } = DASHBOARD_RESOURCE;
    server.registerResource("dashboard", uri, metadata, () => ({
      contents: [{ ...DASHBOARD_RESOURCE, text: dashboardHtml() }],
    }));
  }

  const fallbackCommand = "node scripts/add-subscription.mjs --open-panel";
  async function launchPanel() {
    let opened = false;
    try { ({ opened } = await ensureCodexDashboard(dataDir)); }
    catch { /* Do not disclose broker errors, paths or launch arguments. */ }
    return reply(opened ? "已在默认浏览器打开本机控制面板。" : "请在本机终端运行 " + fallbackCommand,
      { opened, fallbackCommand });
  }

  server.registerTool("open_dashboard", {
    description: isCodexHost
      ? "在本机浏览器打开多模型协同面板，支持订阅配置、套餐切换、自检与脱敏历史。"
      : "打开三模型协同面板，查看模型、环境、连通状态与历史。",
    inputSchema: {},
    ...(isCodexHost ? {} : { _meta: DASHBOARD_META }),
  }, async () => {
    const blocked = guardRecursion();
    if (blocked) return blocked;
    if (isCodexHost) return launchPanel();
    const data = state();
    // Full endpoint metadata is available to the app through app_get_state.
    const providers = data.providers.map(({ baseUrl, docsUrl, ...p }) => p);
    return redactStructured(reply(summary(data), { ...data, providers }),
      s => s.replace(/\b[a-z][\w+.-]*:\/\/[^\s]+/gi, "[REDACTED]"));
  });

  const task = z.string().refine(s => !!s.trim(), "任务不能为空");
  const path = z.string().min(1);
  const options = { memberId: memberIdSchema.optional(), model: modelSchema.optional(), timeoutSec: timeoutSchema.optional() };
  const advisor = {
    task, workdir: path.optional(), role: z.enum(["plan", "review-logic", "copy"]).optional(), ...options,
  };
  const worker = {
    workdir: path, task, resumeSessionId: z.string().min(1).optional(), worktree: z.boolean().optional(),
    readonly: z.boolean().optional(), effort: effortSchema.optional(), skipGitCheck: z.boolean().optional(), ...options,
  };
  const reviewer = {
    repoDir: path, base: z.string().min(1).optional(), commit: z.string().min(1).optional(),
    deep: z.boolean().optional(), round: z.number().int().positive().optional(), context: z.string().optional(), ...options,
  };

  server.registerTool("ask_advisor", {
    description: "请军师独立规划、审查逻辑或优化文案。可指定成员，默认按岗位候选顺序调用。", inputSchema: advisor,
  }, async (args, extra) => guardRecursion() ?? runReply(await runAdvisor({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("delegate_work", {
    description: "委派代码任务。Codex CLI 使用沙箱，API 成员仅提供建议，不能修改工作区。", inputSchema: worker,
  }, async (args, extra) => guardRecursion() ?? runReply(await runWorker({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("review_changes", {
    description: "只读分级审查，返回 PASS 或 BLOCK。API 或 Claude 成员会收到脱敏后的 Git 状态和差异。", inputSchema: reviewer,
  }, async (args, extra) => guardRecursion() ?? runReply(await runReviewer({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("ask_deepseek", {
    description: "ask_advisor 的兼容别名，支持旧版 DeepSeek 模式。",
    inputSchema: { ...advisor, mode: deepSeekModeSchema.optional() },
  }, async (args, extra) => guardRecursion() ?? runReply(await askDeepSeek({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("run_gpt_worker", {
    description: "delegate_work 的兼容别名，支持旧版 GPT 模式。",
    inputSchema: { ...worker, mode: gptModeSchema.optional() },
  }, async (args, extra) => guardRecursion() ?? runReply(await runGptWorker({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("run_gpt_review", {
    description: "review_changes 的兼容别名，API 或 Claude 成员会收到脱敏 Git 差异。",
    inputSchema: { ...reviewer, mode: gptModeSchema.optional() },
  }, async (args, extra) => guardRecursion() ?? runReply(await runGptReview({ ...withHostBudget(args), ...settings(), signal: extra.signal })));

  server.registerTool("get_team_status", {
    description: "查看当前模型配置与本地环境探测结果。", inputSchema: {},
  }, () => {
    const status = getTeamStatus(dataDir);
    return reply(summary(status), { config: status.config, env: status.env, hostMode, depth });
  });

  // Codex 宿主模式仅暴露上述 8 个协同工具，不向模型暴露 app_* 内部面板修改接口（由回环 Web 面板独立鉴权调用）
  if (isCodexHost) return server;

  server.registerTool("app_discover_subscriptions", {
    description: "只读扫描本机 CLI 订阅、编程套餐及本地模型服务。", inputSchema: {}, _meta: APP_ONLY_META,
    annotations: { readOnlyHint: true },
  }, async () => {
    const { config, providers } = settings();
    return reply("扫描完成", await discoverLocalSubscriptions(dataDir, config, providers));
  });

  server.registerTool("app_open_vault_panel", {
    description: "在本机浏览器打开凭据与中转服务配置面板。", inputSchema: {}, _meta: APP_ONLY_META,
  }, async () => guardRecursion() ?? launchPanel());

  server.registerTool("app_get_state", {
    description: "刷新面板数据", inputSchema: {}, _meta: APP_ONLY_META,
  }, () => reply("面板已更新", state()));

  function changeConfig(update: () => void) {
    try {
      getVaultBackendInfo(dataDir);
      update();
      lastHealthCheck = undefined;
      return reply("配置已保存", state());
    } catch (error) {
      return reply(redactSecrets(error instanceof Error ? error.message : String(error)), state(), true);
    }
  }
  const expectedRevision = z.string().min(1).optional();
  server.registerTool("app_save_config", {
    description: "保存成员和岗位配置，拒绝修改可执行路径、凭据和服务地址。",
    inputSchema: { config: z.record(z.unknown()), expectedRevision }, _meta: APP_ONLY_META,
  }, args => changeConfig(() => saveConfig(dataDir, args.config, { expectedRevision: args.expectedRevision })));

  server.registerTool("app_apply_preset", {
    description: "应用团队预设，保留语言与安全设置。",
    inputSchema: { presetId: presetSchema, expectedRevision },
    _meta: APP_ONLY_META,
  }, args => changeConfig(() => applyTeamPreset(dataDir, args.presetId, args.expectedRevision)));

  server.registerTool("app_probe_member", {
    description: "只读检测单个成员的连通性", inputSchema: { memberId: memberIdSchema }, _meta: APP_ONLY_META,
  }, async ({ memberId }, extra) => {
    const { config, providers } = settings();
    if (!config.members.some(m => m.id === memberId)) return reply("找不到指定成员", {}, true);
    const item = await probeSingleMember(config, dataDir, providers, memberId, extra.signal);
    return reply(item.message, item);
  });

  server.registerTool("app_run_health_check", {
    description: "并行检测各岗位的活跃成员", inputSchema: {}, _meta: APP_ONLY_META,
  }, async (_args, extra) => {
    const { config, providers } = settings();
    lastHealthCheck = await runHealthCheck(config, dataDir, providers, extra.signal);
    return reply(lastHealthCheck.overallOk ? "自检通过" : "部分通道不可用", lastHealthCheck);
  });

  server.registerTool("app_get_run_detail", {
    description: "读取单次运行详情", inputSchema: { id: z.string().min(1) }, _meta: APP_ONLY_META,
  }, ({ id }) => {
    const redact = loadConfig(dataDir).security.redactSecrets;
    const detail = getRunDetail(dataDir, id, redact);
    if (!detail) return reply("未找到该记录", {}, true);
    return reply("已读取运行详情", detail);
  });

  server.registerTool("app_clear_history", {
    description: "清空历史和输出文件（需显式传入 confirm: true）",
    inputSchema: { confirm: z.boolean().optional() },
    _meta: APP_ONLY_META,
  }, ({ confirm }) => {
    if (confirm !== true) {
      return reply("请显式确认（confirm: true）后再清空历史记录", { ok: false }, true);
    }
    clearHistory(dataDir);
    return reply("历史已清空", { ok: true });
  });
  return server;
}

export function cliDataDir(argv: string[]) {
  for (const [index, arg] of argv.entries()) {
    if (arg === "--data-dir" || arg.startsWith("--data-dir=")) {
      const dir = arg === "--data-dir" ? argv[index + 1] : arg.slice("--data-dir=".length);
      if (!dir?.trim() || dir.startsWith("--")) throw new Error("--data-dir 需要指定目录");
      return dir;
    }
  }
}

async function main(argv: string[]) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stderr.write("Usage: node server.mjs [--data-dir <dir> | --data-dir=<dir>]\n");
    return;
  }
  const server = createServer(resolveDataDir(cliDataDir(argv)));
  await server.connect(new StdioServerTransport());
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(filename)) {
  main(process.argv.slice(2)).catch(error => {
    process.stderr.write(redactSecrets(String(error)) + "\n");
    process.exitCode = 1;
  });
}
