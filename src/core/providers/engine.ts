import { tmpdir } from "node:os";
import type {
  AdvisorTaskRole, DeepSeekProviderMode, EffortLevel, GptProviderMode, MemberConfig, MemberProbe,
  PluginConfig, ProviderSpec, RoleId, RunRecord,
} from "../../shared/types.js";
import { modelSchema } from "../config.js";
import { capabilityMode, probeEnvironment } from "../envprobe.js";
import { assertSafeDir, redactSecrets } from "../security.js";
import { loadProviderCatalog } from "./catalog.js";
import { claude, codex, copyPacket, gemini, parseReviewVerdict } from "./cli.js";
import { failure, finishRun, type Outcome } from "./common.js";
import { chat } from "./http.js";
import { readReviewDiff, reviewError, reviewPrompt, type ReviewScope } from "./review.js";

interface Options {
  config: PluginConfig;
  dataDir: string;
  providers?: ProviderSpec[];
  memberId?: string;
  model?: string;
  timeoutSec?: number;
  /** 整次工具调用（包含多候选兜底链）的统一绝对截止时间戳（毫秒） */
  deadlineMs?: number;
  signal?: AbortSignal;
}
interface AdvisorOptions extends Options {
  task: string;
  workdir?: string;
  role?: AdvisorTaskRole;
}
interface WorkerOptions extends Options {
  task: string;
  workdir: string;
  resumeSessionId?: string;
  worktree?: boolean;
  readonly?: boolean;
  effort?: EffortLevel;
  skipGitCheck?: boolean;
}
type ReviewOptions = Options & ReviewScope;

const instructions = {
  plan: "独立规划。给出方案、取舍、风险和验证步骤。推测须明确注明。只读，不修改文件。",
  "review-logic": "独立审查逻辑。指出漏洞、反例和边界条件。区分事实和推测。只读，不修改文件。",
  copy: "作为文案编辑，给出自然、清晰、简洁的文案与修改理由。只读，不修改文件。",
};

interface Invocation {
  dataDir: string;
  member: MemberConfig;
  probe: MemberProbe;
  provider: ProviderSpec;
  role: RoleId;
  model: string;
  effort?: EffortLevel;
  timeoutSec: number;
  signal?: AbortSignal;
  cwd?: string;
  worker?: WorkerOptions;
  health?: boolean;
  system: string;
  task: string;
}

// 连通性自检共用实际适配器，但不走历史记录、角色兜底或剪贴板路径。
export async function invokeMember(call: Invocation): Promise<Outcome> {
  const { member, probe, provider, role, model, effort, timeoutSec, signal, cwd, worker, health, system, task } = call;
  const command = probe.detectedPath;
  const dataDir = call.dataDir;
  const fail = (message: string, timeout = false) => failure(provider.id, model, message, timeout);
  if (signal?.aborted) return fail("任务已取消", true);
  if (!probe.available) return fail(probe.detail);
  switch (provider.adapter) {
    case "codex-cli": {
      if (!command) return fail("未找到 Codex CLI");
      return codex({
        dataDir,
        command, cwd: cwd ?? tmpdir(), prompt: worker ? task : [system, task].filter(Boolean).join("\n"),
        model, effort: effort ?? "high", timeoutSec, signal, health,
        readonly: role !== "worker" || worker?.readonly || health,
        skipGitCheck: health || !cwd || worker?.skipGitCheck,
        resumeSessionId: worker?.resumeSessionId, worktree: worker?.worktree,
      });
    }
    case "claude-cli":
      if (!command) return fail("未找到 Claude CLI");
      return claude({ command, dataDir, model, apiModel: member.apiModel, cwd: role === "reviewer" ? undefined : cwd,
        system, task, timeoutSec, signal, health });
    case "gemini-cli":
      if (!command) return fail("未找到 Gemini CLI");
      return gemini({ command, dataDir, model, cwd: role === "reviewer" || health ? undefined : cwd,
        prompt: [system, task].filter(Boolean).join("\n"), timeoutSec, signal });
    case "clipboard": {
      if (health) return fail("剪贴板接力无法进行实时连通检测");
      const packet = redactSecrets([
        "【提问包】", "岗位：" + role, "模型：" + model, system,
        cwd && "工作目录（请另附所需代码）：" + cwd, "任务：\n" + task,
      ].filter(Boolean).join("\n"));
      const copied = await copyPacket(packet, signal, timeoutSec);
      if (signal?.aborted) return fail("任务已取消", true);
      const message = copied ? "提问包已复制，请手动转交。" : "无法写入剪贴板，请手动复制以下内容。";
      return { provider: provider.id, model, status: "clipboard", exitCode: copied ? 0 : 1, output: message + "\n" + packet };
    }
    default:
      return chat({ dataDir, provider, model, system, task, timeoutSec, effort, signal });
  }
}

interface Job {
  role: RoleId;
  label: string;
  cwd?: string;
  task: string;
  system: string;
  worker?: WorkerOptions;
  review?: ReviewOptions;
  legacy?: boolean;
}

async function dispatch(opts: Options, job: Job) {
  const started = Date.now();
  const { config, dataDir, memberId, signal } = opts;
  const { role, label, cwd, worker, review } = job;
  const providers = opts.providers ?? loadProviderCatalog(dataDir);
  const env = probeEnvironment(config, dataDir, providers);
  const keys = providers.flatMap(p => p.source === "local" && p.credentialEnv ? [p.credentialEnv] : []);
  const chain = memberId !== undefined ? [memberId] : config.roles[role].candidates;
  const maxRounds = config.roles.reviewer.maxReviewRounds ?? 2;
  const invalid = review ? reviewError(review, maxRounds)
    : worker?.resumeSessionId !== undefined && worker.worktree ? "resumeSessionId 和 worktree 不能同时指定" : undefined;
  const fallbackAttempts: string[] = [];
  const attemptNotes: string[] = [];
  const meta: Pick<RunRecord, "kind" | "roleId" | "roleLabel" | "workdir" | "round" | "deep" |
    "fallbackAttempts" | "memberId" | "adapter" | "capabilityMode" | "effort"> = {
    kind: role, roleId: role, roleLabel: label, workdir: cwd, fallbackAttempts,
    ...(review && { round: review.round ?? 1, deep: review.deep ?? false }),
  };
  let result = failure("unknown", opts.model ?? "", "没有可用的候选成员");
  for (const [index, id] of chain.entries()) {
    const member = config.members.find(m => m.id === id);
    const probe = env.members.find(m => m.memberId === id);
    const provider = providers.find(p => p.id === member?.providerId);
    const adapter = provider?.adapter;
    const effort = worker?.effort ?? (review?.deep ? config.roles.reviewer.deepReviewEffort : undefined) ?? member?.effort;
    let model = modelSchema.parse(opts.model ?? member?.model ?? "unknown");
    if (job.legacy && provider?.id === "deepseek" && ["deepseek-v4.1-flash", "deepseek-v4-flash"].includes(model)) {
      model = member?.apiModel ?? member?.model ?? provider.defaultModel;
    }
    Object.assign(meta, {
      memberId: id, adapter, capabilityMode: adapter && capabilityMode(adapter, role, worker?.readonly),
      effort: provider?.supportsEffort ? effort : undefined,
    });
    const fail = (reason: string, timedOut = false) => failure(member?.providerId ?? "unknown", model, reason, timedOut);
    if (invalid || signal?.aborted) {
      result = fail(invalid ?? "任务已取消", signal?.aborted);
      break;
    }
    if (!member || !provider || !probe?.available) {
      result = fail(probe?.detail ?? "找不到指定成员或厂商");
    } else {
      const rawTimeoutSec = opts.timeoutSec ?? member.timeoutSec;
      let timeoutSec = rawTimeoutSec;
      if (opts.deadlineMs !== undefined) {
        const remainingMs = opts.deadlineMs - Date.now();
        if (remainingMs <= 0) {
          result = fail("整次调用已达到宿主总超时上限，停止继续兜底", true);
          break;
        }
        const remainingSec = Math.max(1, Math.ceil(remainingMs / 1000));
        timeoutSec = rawTimeoutSec > 0 ? Math.min(rawTimeoutSec, remainingSec) : remainingSec;
      }
      const attemptStart = Date.now();
      let system = job.system;
      let task = job.task;
      let truncated = false;
      if (review) {
        const direct = adapter === "codex-cli";
        system = redactSecrets(reviewPrompt(review, maxRounds, direct), keys);
        if (!direct && adapter !== "clipboard") {
          const diff = await readReviewDiff({ ...review, repoDir: cwd! }, timeoutSec, keys, signal);
          if ("error" in diff) {
            result = fail(diff.error, diff.timedOut);
            break;
          }
          task = diff.text;
          truncated = diff.truncated;
        }
      }
      const remaining = timeoutSec > 0 ? timeoutSec - (Date.now() - attemptStart) / 1000 : 0;
      try {
        result = timeoutSec > 0 && remaining <= 0 ? fail("任务超时", true)
          : await invokeMember({
            dataDir, member, probe, provider, role, model, effort, timeoutSec: remaining, signal, cwd, worker, system, task,
          });
      } catch (error) {
        result = fail(redactSecrets(error instanceof Error ? error.message : "成员调用失败", keys));
      }
      if (signal?.aborted) {
        result = fail("任务已取消", true);
        break;
      }
      if (result.status === "ok" && worker && adapter !== "codex-cli") {
        result.status = "suggest";
        result.output = (adapter === "claude-cli" || adapter === "gemini-cli" ? "【CLI 只读建议】" : "【纯 API 只读建议】") +
          "未修改工作区文件\n" + result.output;
      }
      if (result.status === "ok" && review) {
        result.verdict = parseReviewVerdict(result.output);
        if (result.verdict === "BLOCK") result.status = "blocked";
        if (!result.verdict) {
          result.status = "error";
          result.output = "未在末尾行识别到正式审查结论（VERDICT: PASS / BLOCK），请人工核实。\n" + result.output;
        }
        if (truncated) result.output = "【差异超过 120 KB，已截断，审查仅覆盖部分内容】\n" + result.output;
      }
    }
    if (result.status !== "error" && result.status !== "timeout") break;
    attemptNotes.push(`${id}: ${result.output.trim().split(/\r?\n/)[0].slice(0, 180)}`);
    if (index + 1 < chain.length) fallbackAttempts.push(id);
  }
  if ((result.status === "error" || result.status === "timeout") && attemptNotes.length > 1) {
    result.output = `【候选链均失败】${attemptNotes.join(" | ")}\n${result.output}`;
  }
  if (job.legacy) {
    if (result.provider === "deepseek") result.provider = "deepseek-api";
    if (result.provider === "openai") result.provider = "openai-api";
    if (result.provider === "claude-code" && env.claudeUsesDeepSeek) result.provider = "claude-deepseek";
  }
  if (keys.length && config.security.redactSecrets) result.output = redactSecrets(result.output, keys);
  return finishRun(opts, started, meta, result);
}

function advisor(opts: AdvisorOptions, legacy = false) {
  const role = opts.role ?? "plan";
  return dispatch(opts, {
    role: "advisor", label: "军师 " + role, task: opts.task, system: instructions[role], legacy,
    cwd: opts.workdir === undefined ? undefined : assertSafeDir(opts.workdir),
  });
}

function worker(opts: WorkerOptions, legacy = false) {
  return dispatch(opts, {
    role: "worker", label: "执行员", task: opts.task, cwd: assertSafeDir(opts.workdir), worker: opts, legacy,
    system: "仅给出方案或代码建议，不得修改工作区，不能接续本地会话。",
  });
}

function reviewer(opts: ReviewOptions, legacy = false) {
  return dispatch(opts, {
    role: "reviewer", label: "审查员", task: "", cwd: assertSafeDir(opts.repoDir), review: opts, system: "", legacy,
  });
}

export function runAdvisor(opts: AdvisorOptions) { return advisor(opts); }
export function runWorker(opts: WorkerOptions) { return worker(opts); }
export function runReviewer(opts: ReviewOptions) { return reviewer(opts); }

const modeProvider = {
  codex: "codex-cli", "openai-api": "openai", "claude-deepseek": "claude-code",
  "deepseek-api": "deepseek", clipboard: "clipboard",
};

function legacyOptions<T extends Options>(opts: T & { mode?: DeepSeekProviderMode | GptProviderMode }): T {
  const { mode, memberId, config } = opts;
  if (memberId !== undefined || !mode || mode === "auto") return opts;
  const provider = modeProvider[mode];
  const selected = config.members.find(m => m.providerId === provider && m.enabled)
    ?? config.members.find(m => m.providerId === provider);
  // 显式指定的旧模式不可静默切换厂商。
  return { ...opts, memberId: selected?.id ?? "" };
}

export function askDeepSeek(opts: AdvisorOptions & { mode?: DeepSeekProviderMode }) {
  return advisor(legacyOptions(opts), true);
}
export function runGptWorker(opts: WorkerOptions & { mode?: GptProviderMode }) {
  return worker(legacyOptions(opts), true);
}
export function runGptReview(opts: ReviewOptions & { mode?: GptProviderMode }) {
  return reviewer(legacyOptions(opts), true);
}
