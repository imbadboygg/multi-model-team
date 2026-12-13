import { createHash, randomUUID } from "node:crypto";
import { readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { DEFAULT_CONFIG, type LegacyPluginConfigV1, type PluginConfig, type TeamPresetId, type RoleId } from "../shared/types.js";
import { withFileLock } from "./lock.js";
import { safeSetting } from "./security.js";
import { buildPresetConfig, loadProviderCatalog, modelSchema } from "./providers/catalog.js";

export { modelSchema };

export function resolveDataDir(cliDataDir?: string): string {
  const custom = cliDataDir?.trim() || process.env.M3T_DATA_DIR?.trim();
  if (custom) return resolve(custom);
  const root = process.platform === "win32"
    ? process.env.APPDATA || join(homedir(), "AppData", "Roaming")
    : process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : join(homedir(), ".config");
  return resolve(root, "multi-model-team");
}

export const effortSchema = z.enum(["low", "medium", "high", "xhigh", "max", "ultra", "persistent"]);
export const deepSeekModeSchema = z.enum(["auto", "claude-deepseek", "deepseek-api", "clipboard"]);
export const gptModeSchema = z.enum(["auto", "codex", "openai-api"]);
export const timeoutSchema = z.number().int().min(0).max(2147483);
export const memberIdSchema = z.string().regex(/^[\w-]{1,48}$/).refine(value => safeSetting(value));
const rounds = z.number().int().min(1).max(10);
const binary = z.string().trim().min(1).refine(value => safeSetting(value)).nullable();
const pathsSchema = z.object({ codexPath: binary.optional(), claudePath: binary.optional() });
const security = z.object({ redactSecrets: z.boolean() }).strict();
const ui = z.object({ locale: z.enum(["zh-CN", "en"]) }).strict();
const member = z.object({
  id: memberIdSchema, name: z.string().trim().min(1).max(128).refine(value => safeSetting(value)),
  providerId: memberIdSchema, model: modelSchema, apiModel: modelSchema.optional(), effort: effortSchema.optional(),
  timeoutSec: timeoutSchema, enabled: z.boolean(),
}).strict();
const binding = z.object({
  candidates: z.array(memberIdSchema).max(20),
  deepReviewEffort: effortSchema.optional(), maxReviewRounds: rounds.optional(),
}).strict();
const roles = z.object({ advisor: binding, worker: binding, reviewer: binding }).strict();
const schema = z.object({
  version: z.literal(2), members: z.array(member).max(20), roles, security, ui,
}).strict();
const patchSchema = schema.partial().extend({ roles: roles.partial().optional() });

const legacy = z.object({
  version: z.literal(1),
  gpt: z.object({
    enabled: z.boolean(), provider: gptModeSchema, model: modelSchema, effort: effortSchema,
    deepReviewEffort: effortSchema, timeoutSec: timeoutSchema, maxReviewRounds: rounds,
    codexPath: binary.default(null), openaiBaseUrl: z.string().default("https://api.openai.com/v1"),
  }).strict(),
  deepseek: z.object({
    enabled: z.boolean(), provider: deepSeekModeSchema, model: modelSchema, apiModel: modelSchema,
    timeoutSec: timeoutSchema, claudePath: binary.default(null), apiBaseUrl: z.string().default("https://api.deepseek.com"),
  }).strict(),
  security, ui,
}).strict();

const oldIds = {
  codex: "codex-main", "openai-api": "openai-fallback",
  "claude-deepseek": "deepseek-cli", "deepseek-api": "deepseek-api", clipboard: "clipboard-handoff",
};

function migrate({ gpt, deepseek, ui, security }: LegacyPluginConfigV1): PluginConfig {
  const config = buildPresetConfig("codex-deepseek", ui, security);
  for (const m of config.members) {
    if (m.providerId === "codex-cli" || m.providerId === "openai") {
      Object.assign(m, { enabled: gpt.enabled, model: gpt.model, effort: gpt.effort, timeoutSec: gpt.timeoutSec });
    } else {
      m.enabled = deepseek.enabled;
      m.timeoutSec = deepseek.timeoutSec;
      if (m.providerId === "claude-code") Object.assign(m, { model: deepseek.model, apiModel: deepseek.apiModel });
      if (m.providerId === "deepseek") m.model = deepseek.apiModel;
    }
  }
  if (deepseek.provider !== "auto") config.roles.advisor.candidates = [oldIds[deepseek.provider]];
  // 旧版审查仅由 GPT 承担，迁移不能把仓库差异自动交给另一家厂商。
  if (gpt.provider !== "auto") config.roles.worker.candidates = [oldIds[gpt.provider]];
  config.roles.reviewer = {
    candidates: [...config.roles.worker.candidates],
    deepReviewEffort: gpt.deepReviewEffort, maxReviewRounds: gpt.maxReviewRounds,
  };
  return config;
}

function validateLinks(config: PluginConfig, dataDir?: string) {
  const ids = new Set(config.members.map(m => m.id));
  if (ids.size !== config.members.length) throw new Error("成员 ID 重复");
  if (dataDir !== undefined) {
    const catalog = loadProviderCatalog(dataDir);
    const keys = catalog.flatMap(p => p.source === "local" && p.credentialEnv ? [p.credentialEnv] : []);
    for (const m of config.members) {
      if (!catalog.some(p => p.id === m.providerId)) throw new Error("未知的 providerId");
      if (keys.length && [m.id, m.name, m.model, m.apiModel, m.providerId].some(v => v && !safeSetting(v, keys))) {
        throw new Error("配置不能包含凭据");
      }
    }
  }
  for (const { candidates } of Object.values(config.roles)) {
    if (candidates.some(id => !ids.has(id))) throw new Error("候选链引用的 memberId 不存在");
    if (new Set(candidates).size !== candidates.length) throw new Error("候选成员重复");
  }
}

export function revisionOf(config: PluginConfig): string {
  return createHash("sha256").update(JSON.stringify(config)).digest("hex").slice(0, 16);
}

interface DiskState {
  diskConfig: PluginConfig;
  paths: z.infer<typeof pathsSchema>;
  originalV1?: string;
}

function readDisk(dataDir: string, strict = false): DiskState {
  const defaults = { diskConfig: structuredClone(DEFAULT_CONFIG), paths: {} };
  let raw: string;
  try {
    raw = readFileSync(join(dataDir, "config.json"), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return defaults;
    throw error;
  }
  try {
    const json = JSON.parse(raw.replace(/^\uFEFF/, ""));
    if (json?.version === 1) {
      const v1 = legacy.parse(json);
      return {
        diskConfig: migrate(v1), originalV1: raw,
        paths: { codexPath: v1.gpt.codexPath, claudePath: v1.deepseek.claudePath },
      };
    }
    // 两个本机路径只在磁盘层往返，绝不作为可编辑的 PluginConfig 字段暴露。
    const paths = pathsSchema.parse(json);
    const { codexPath, claudePath, ...publicConfig } = json;
    const diskConfig = schema.parse(publicConfig);
    validateLinks(diskConfig);
    return { diskConfig, paths };
  } catch (error) {
    if (!strict) return defaults;
    const reason = error instanceof SyntaxError ? "语法错误" : "无效字段或版本";
    throw new Error("config.json 存在" + reason + "，已拒绝覆盖，请先手动修复或备份。");
  }
}

export function loadDiskConfig(dataDir: string, opts?: { strictParse?: boolean }): PluginConfig {
  return readDisk(dataDir, opts?.strictParse).diskConfig;
}

const codexVars = ["M3T_CODEX_PATH", "CODEX_BIN", "M3T_GPT_CODEX_PATH"];
const claudeVars = ["M3T_CLAUDE_PATH", "CLAUDE_BIN", "M3T_DEEPSEEK_CLAUDE_PATH"];

export function localPaths(dataDir: string) {
  const { paths } = readDisk(dataDir);
  const lookup = (names: string[]) => names.map(key => binary.safeParse(process.env[key])).find(p => p.success)?.data;
  return {
    codexPath: lookup(codexVars) ?? paths.codexPath,
    claudePath: lookup(claudeVars) ?? paths.claudePath,
  };
}

function effective(disk: PluginConfig) {
  const config = structuredClone(disk);
  const active = new Set<string>();
  function env<T>(names: string[], rule: z.ZodType<T, z.ZodTypeDef, unknown>, apply: (v: T) => void) {
    for (const name of names) {
      const input = process.env[name]?.trim();
      if (!input) continue;
      const result = rule.safeParse(input);
      if (!result.success) continue;
      active.add(name);
      apply(result.data);
      break;
    }
  }
  const bool = z.string().regex(/^(true|false|1|0)$/i).transform(v => /^(true|1)$/i.test(v));
  const integer = z.string().regex(/^\d+$/).transform(Number);
  env(["M3T_REDACT_SECRETS"], bool, v => config.security.redactSecrets = v);
  env(["M3T_LOCALE", "M3T_UI_LOCALE"], ui.shape.locale, v => config.ui.locale = v);
  env(codexVars, binary, () => {});
  env(claudeVars, binary, () => {});
  for (const m of config.members) {
    const gpt = m.providerId === "codex-cli" || m.providerId === "openai";
    if (!gpt && !["deepseek", "claude-code", "clipboard"].includes(m.providerId)) continue;
    const prefix = gpt ? "M3T_GPT_" : "M3T_DEEPSEEK_";
    env([prefix + "ENABLED"], bool, v => m.enabled = v);
    env([prefix + "TIMEOUT_SEC"], integer.pipe(timeoutSchema), v => m.timeoutSec = v);
    if (gpt) env([prefix + "EFFORT"], effortSchema, v => m.effort = v);
    if (m.providerId !== "clipboard") {
      env(m.providerId === "deepseek" ? [prefix + "API_MODEL", prefix + "MODEL"] : [prefix + "MODEL"],
        modelSchema, v => m.model = v);
    }
    if (m.providerId === "claude-code") env([prefix + "API_MODEL"], modelSchema, v => m.apiModel = v);
  }
  env(["M3T_GPT_DEEP_REVIEW_EFFORT"], effortSchema, v => config.roles.reviewer.deepReviewEffort = v);
  env(["M3T_GPT_MAX_REVIEW_ROUNDS"], integer.pipe(rounds), v => config.roles.reviewer.maxReviewRounds = v);
  function select(role: RoleId, mode: keyof typeof oldIds | "auto") {
    if (mode !== "auto" && config.members.some(m => m.id === oldIds[mode])) config.roles[role].candidates = [oldIds[mode]];
  }
  env(["M3T_GPT_PROVIDER"], gptModeSchema, v => { select("worker", v); select("reviewer", v); });
  env(["M3T_DEEPSEEK_PROVIDER"], deepSeekModeSchema, v => select("advisor", v));
  return { config, envOverrides: [...active] };
}

export function loadConfigBundle(dataDir: string) {
  const { diskConfig, originalV1 } = readDisk(dataDir);
  return {
    ...effective(diskConfig), diskConfig, configRevision: revisionOf(diskConfig),
    migratedFromV1: originalV1 !== undefined,
  };
}

export function loadConfig(dataDir: string): PluginConfig {
  return loadConfigBundle(dataDir).config;
}

function updateDisk(
  dataDir: string, expectedRevision: string | undefined, update: (disk: PluginConfig) => PluginConfig,
): PluginConfig {
  return withFileLock(join(dataDir, "config.lock"), () => {
    const { diskConfig, paths, originalV1 } = readDisk(dataDir, true);
    if (expectedRevision !== undefined && revisionOf(diskConfig) !== expectedRevision) {
      throw new Error("配置已在其他窗口被更新，请先点击刷新后再保存。");
    }
    const config = schema.parse(update(diskConfig));
    validateLinks(config, dataDir);
    const tmp = join(dataDir, "config." + randomUUID() + ".tmp");
    try {
      const disk = { ...config, ...paths };
      if (!paths.codexPath) delete disk.codexPath;
      if (!paths.claudePath) delete disk.claudePath;
      writeFileSync(tmp, JSON.stringify(disk, null, 2) + "\n", { flag: "wx", mode: 0o600 });
      if (originalV1 !== undefined) {
        writeFileSync(join(dataDir, "config.v1.backup." + Date.now() + ".json"), originalV1, { flag: "wx", mode: 0o600 });
      }
      renameSync(tmp, join(dataDir, "config.json"));
    } finally {
      rmSync(tmp, { force: true });
    }
    return effective(config).config;
  });
}

// 某些客户端会把整个生效配置回传。未编辑的环境覆盖值应还原为原磁盘值。
function removeEchoedOverrides(next: PluginConfig, disk: PluginConfig) {
  const { config, envOverrides } = effective(disk);
  if (!envOverrides.length) return;
  function restore<T extends object>(value: T, saved: T, active: T) {
    for (const key of Object.keys(active) as (keyof T)[]) {
      if (isDeepStrictEqual(saved[key], active[key]) || !isDeepStrictEqual(value[key], active[key])) continue;
      if (Object.hasOwn(saved, key)) value[key] = saved[key];
      else delete value[key];
    }
  }
  restore(next.security, disk.security, config.security);
  restore(next.ui, disk.ui, config.ui);
  for (const role of Object.keys(disk.roles) as RoleId[]) {
    restore(next.roles[role], disk.roles[role], config.roles[role]);
  }
  for (const m of next.members) {
    const index = disk.members.findIndex(old => old.id === m.id && old.providerId === m.providerId);
    if (index >= 0) restore(m, disk.members[index], config.members[index]);
  }
}

export function saveConfig(dataDir: string, patch: unknown, opts?: { expectedRevision?: string; allowPrivileged?: boolean }): PluginConfig {
  return updateDisk(dataDir, opts?.expectedRevision, disk => {
    const result = patchSchema.safeParse(patch);
    if (!result.success) throw new Error("配置无效，禁止修改特权字段。请检查成员 ID、模型、成员数量及岗位设置。");
    const input = result.data;
    const next = { ...disk, ...input, roles: { ...disk.roles, ...input.roles } };
    removeEchoedOverrides(next, disk);
    return next;
  });
}

export function applyTeamPreset(dataDir: string, presetId: TeamPresetId, expectedRevision?: string): PluginConfig {
  return updateDisk(dataDir, expectedRevision, disk => buildPresetConfig(presetId, disk.ui, disk.security));
}
