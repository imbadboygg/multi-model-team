#!/usr/bin/env node
/**
 * Multi-Model Team v3.0 — Codex（CLI & 桌面版）跨平台一键安装 / 卸载 / 自检脚本（安全加固版）
 *
 * 用法：
 *   node scripts/install-codex.mjs install [--with-rules] [--dry-run] [--force] [--codex-home <dir>] [--data-dir <dir>]
 *   node scripts/install-codex.mjs uninstall [--dry-run] [--purge-data] [--codex-home <dir>] [--data-dir <dir>]
 *   node scripts/install-codex.mjs doctor [--codex-home <dir>] [--data-dir <dir>]
 */
import { spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  chmodSync,
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = dirname(dirname(__filename));
export const SERVER_NAME = "multi-model-team";
export const SKILL_NAME = "multi-model-orchestrator";
export const RULE_BEGIN_PREFIX = "<!-- m3t:codex-rules:begin";
export const RULE_END = "<!-- m3t:codex-rules:end -->";
const PLUGIN_VERSION = "3.1.1";

/** 需要透传给 Codex MCP 子进程的本机环境变量名（仅列变量名，绝不写密钥原值！） */
export const FORWARDED_ENV_VARS = [
  "M3T_DEPTH",
  "M3T_HOST_TIMEOUT_CAP_SEC",
  "CODEX_HOME",
  "CLAUDE_CONFIG_DIR",
  "GEMINI_CLI_HOME",
  "DEEPSEEK_API_KEY",
  "DASHSCOPE_API_KEY",
  "MOONSHOT_API_KEY",
  "ZHIPUAI_API_KEY",
  "ARK_API_KEY",
  "SILICONFLOW_API_KEY",
  "OPENAI_API_KEY",
  "ANTHROPIC_API_KEY",
  "OPENROUTER_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_BIN",
  "M3T_GEMINI_PATH",
  "ANTHROPIC_AUTH_TOKEN",
  "ZHIPU_CODING_API_KEY",
  "DASHSCOPE_CODING_API_KEY",
  "ARK_CODING_API_KEY",
  "MOONSHOT_CODING_API_KEY",
];

function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

export function resolveCodexHome(override) {
  const custom = override?.trim() || process.env.CODEX_HOME?.trim();
  return resolve(custom || join(homedir(), ".codex"));
}

export function resolveSharedDataDir(override) {
  const custom = override?.trim() || process.env.M3T_DATA_DIR?.trim();
  if (custom) return resolve(custom);
  const root = process.platform === "win32"
    ? process.env.APPDATA || join(homedir(), "AppData", "Roaming")
    : process.platform === "darwin"
      ? join(homedir(), "Library", "Application Support")
      : join(homedir(), ".config");
  return resolve(root, SERVER_NAME);
}

export function tomlString(value) {
  return JSON.stringify(String(value));
}

function detectEol(text) {
  return text.includes("\r\n") ? "\r\n" : "\n";
}

function stripBom(text) {
  return text.startsWith("\uFEFF") ? { bom: "\uFEFF", body: text.slice(1) } : { bom: "", body: text };
}

/** 构造标准 [mcp_servers.multi-model-team] 及其 .env 子表片段（不写死 M3T_DEPTH=0，改由 env_vars 继承防递归） */
export function buildTomlMcpSection({ nodePath, serverPath, dataDir, eol = "\n" }) {
  const envVarsList = FORWARDED_ENV_VARS.map((v) => tomlString(v)).join(", ");
  return [
    `[mcp_servers.${SERVER_NAME}]`,
    `command = ${tomlString(nodePath)}`,
    `args = [${tomlString(serverPath)}, "--data-dir", ${tomlString(dataDir)}]`,
    `env_vars = [${envVarsList}]`,
    `startup_timeout_sec = 30`,
    `tool_timeout_sec = 3600`,
    ``,
    `[mcp_servers.${SERVER_NAME}.env]`,
    `M3T_HOST = "codex"`,
    `M3T_OPEN_BROWSER = "1"`,
  ].join(eol);
}

/**
 * 解析 TOML 表头路径段（正确支持带双引号/单引号/点号周围空白的合法 TOML 键，如 [mcp_servers."multi-model-team".env]）。
 * 非合法表头返回 null。
 */
export function parseTomlTableHeader(line) {
  let i = 0;
  while (i < line.length && (line[i] === " " || line[i] === "\t")) i++;
  if (line[i] !== "[") return null;
  const isArray = line[i + 1] === "[";
  i += isArray ? 2 : 1;

  const keys = [];
  while (i < line.length) {
    while (i < line.length && (line[i] === " " || line[i] === "\t")) i++;
    if (i >= line.length) return null;

    let key = "";
    if (line[i] === '"') {
      i++;
      while (i < line.length && line[i] !== '"') {
        if (line[i] === "\\") {
          i++;
          if (i >= line.length) return null;
          if (line[i] === "u" || line[i] === "U") {
            const hexLen = line[i] === "u" ? 4 : 8;
            const hex = line.slice(i + 1, i + 1 + hexLen);
            if (hex.length !== hexLen || !/^[0-9a-fA-F]+$/.test(hex)) return null;
            key += String.fromCodePoint(Number.parseInt(hex, 16));
            i += hexLen;
          } else {
            key += line[i] === "n" ? "\n" : line[i] === "t" ? "\t" : line[i];
          }
        } else {
          key += line[i];
        }
        i++;
      }
      if (line[i] !== '"') return null;
      i++;
    } else if (line[i] === "'") {
      i++;
      while (i < line.length && line[i] !== "'") {
        key += line[i++];
      }
      if (line[i] !== "'") return null;
      i++;
    } else {
      const start = i;
      while (i < line.length && /[A-Za-z0-9_-]/.test(line[i])) i++;
      if (i === start) return null;
      key = line.slice(start, i);
    }
    keys.push(key);

    while (i < line.length && (line[i] === " " || line[i] === "\t")) i++;
    if (line[i] === ".") {
      i++;
      continue;
    }
    if (isArray) {
      if (line[i] !== "]" || line[i + 1] !== "]") return null;
      i += 2;
    } else {
      if (line[i] !== "]") return null;
      i += 1;
    }
    break;
  }

  while (i < line.length && (line[i] === " " || line[i] === "\t")) i++;
  if (i < line.length && line[i] !== "#") return null;
  return keys.length > 0 ? { keys, isArray } : null;
}

function isOwnedTableKeys(keys) {
  return keys.length >= 2 && keys[0] === "mcp_servers" && keys[1] === SERVER_NAME;
}

/**
 * TOML 词法状态机：逐行推进字符串上下文（严格区分 """ / ''' 多行字符串、普通引号字符串与 # 注释），
 * 绝不把多行字符串内部的 `[mcp_servers.multi-model-team]` 文本误判为表头，也绝不修改其他行内容！
 */
function advanceTomlLineState(line, state) {
  let i = 0;
  let { multiline } = state; // null | '"""' | "'''"
  while (i < line.length) {
    if (multiline === '"""') {
      if (line[i] === "\\") {
        i += 2;
        continue;
      }
      if (line.startsWith('"""', i)) {
        multiline = null;
        i += 3;
        continue;
      }
      i++;
      continue;
    }
    if (multiline === "'''") {
      if (line.startsWith("'''", i)) {
        multiline = null;
        i += 3;
        continue;
      }
      i++;
      continue;
    }

    const ch = line[i];
    if (ch === "#") break;
    if (line.startsWith('"""', i)) {
      multiline = '"""';
      i += 3;
      continue;
    }
    if (line.startsWith("'''", i)) {
      multiline = "'''";
      i += 3;
      continue;
    }
    if (ch === '"') {
      i++;
      while (i < line.length && line[i] !== '"') {
        if (line[i] === "\\") i += 2;
        else i++;
      }
      if (i < line.length) i++;
      continue;
    }
    if (ch === "'") {
      i++;
      while (i < line.length && line[i] !== "'") i++;
      if (i < line.length) i++;
      continue;
    }
    i++;
  }
  return { multiline };
}

/** 扫描 TOML 校验引号闭合、非重复表头，并拒绝难以安全按段追加的顶层内联/点号 mcp_servers 写法 */
function validateTomlStructure(rawText, opts = {}) {
  const { body } = stripBom(rawText);
  const lines = body.split(/\r?\n/);
  let state = { multiline: null };
  let currentTable = null;
  const seenTables = new Set();
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (!state.multiline) {
      const header = parseTomlTableHeader(line);
      if (header) {
        currentTable = header.keys;
        if (!header.isArray) {
          const key = header.keys.join("\0");
          if (seenTables.has(key)) {
            throw new Error(`TOML 校验失败：第 ${idx + 1} 行出现重复表 [${header.keys.join(".")}]`);
          }
          seenTables.add(key);
        }
      } else if (opts.rejectInlineMcpServers) {
        const trimmed = line.trim();
        if (trimmed && !trimmed.startsWith("#")) {
          // 顶层（无表头）定义 mcp_servers = { ... } 或 mcp_servers.xxx = ... 时，再追加 [mcp_servers.multi-model-team] 会触发非法重复表
          if (currentTable === null && /^(?:"mcp_servers"|'mcp_servers'|mcp_servers)\s*(?:=|\.)/.test(trimmed)) {
            throw new Error(
              `检测到不支持分段补丁的 TOML 写法（第 ${idx + 1} 行内联/点号定义 mcp_servers），为保护原配置已中止修改，请使用官方 codex mcp add 命令注册。`,
            );
          }
          if (
            currentTable &&
            currentTable.length === 1 &&
            currentTable[0] === "mcp_servers" &&
            /^(?:"multi-model-team"|'multi-model-team'|multi-model-team)\s*(?:=|\.)/.test(trimmed)
          ) {
            throw new Error(
              `检测到 [mcp_servers] 表内直接定义了 ${SERVER_NAME}，为保护原配置已中止分段补丁，请手动清理或使用 codex mcp add。`,
            );
          }
        }
      }
    }
    state = advanceTomlLineState(line, state);
  }
  if (state.multiline) {
    throw new Error("TOML 校验失败：存在未闭合的多行字符串");
  }
}

/** 从 config.toml 中安全移除 [mcp_servers.multi-model-team] 及其所有子表，完整保留其他行的字节、注释与多行字符串 */
export function removeTomlMcpSection(rawText) {
  const { bom, body } = stripBom(rawText);
  if (!body) return { text: rawText, removed: false };
  const eol = detectEol(body);
  const lines = body.split(/\r?\n/);
  const hasTrailingEol = body.endsWith("\n");
  if (hasTrailingEol) lines.pop();

  let state = { multiline: null };
  let skipping = false;
  let removed = false;
  const kept = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!state.multiline) {
      const header = parseTomlTableHeader(line);
      if (header) {
        if (isOwnedTableKeys(header.keys)) {
          // 同时清理本表前紧邻的一条孤立分隔空行，避免留下多余空白
          if (removed === false && kept.length > 0 && kept[kept.length - 1].trim() === "") {
            kept.pop();
          }
          skipping = true;
          removed = true;
          state = advanceTomlLineState(line, state);
          continue;
        }
        if (skipping) {
          skipping = false;
        }
      }
    }
    if (!skipping) {
      kept.push(line);
    }
    state = advanceTomlLineState(line, state);
  }

  if (!removed) return { text: rawText, removed: false };
  while (kept.length > 0 && kept[kept.length - 1].trim() === "") kept.pop();
  const out = kept.length ? bom + kept.join(eol) + eol : bom;
  validateTomlStructure(out);
  return { text: out, removed: true };
}

/** 幂等插入或替换 [mcp_servers.multi-model-team] 配置段，写入前做完整 TOML 结构自检 */
export function upsertTomlMcpSection(rawText, params) {
  if (rawText.trim()) validateTomlStructure(rawText, { rejectInlineMcpServers: true });
  const { bom, body } = stripBom(rawText);
  const eol = rawText ? detectEol(body) : process.platform === "win32" ? "\r\n" : "\n";
  const cleaned = removeTomlMcpSection(rawText).text;
  const { body: cleanBody } = stripBom(cleaned);
  const section = buildTomlMcpSection({ ...params, eol });
  const trimmed = cleanBody.replace(/(?:\r?\n)+$/, "");
  const out = bom + (trimmed ? `${trimmed}${eol}${eol}${section}${eol}` : `${section}${eol}`);
  validateTomlStructure(out);
  return out;
}

/** 检测 AGENTS.md 中已有标记块是否被用户手工修改过 */
function inspectMarkedBlock(rawText) {
  const { body } = stripBom(rawText);
  const eol = detectEol(body);
  const re = new RegExp(
    `(${RULE_BEGIN_PREFIX.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})([^>]*)-->\\r?\\n([\\s\\S]*?)\\r?\\n${RULE_END.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`,
    "m",
  );
  const match = body.match(re);
  if (!match) return { found: false, modified: false, re };
  const expected = (match[2] ?? "").match(/sha=([a-f0-9]+)/)?.[1];
  const inner = (match[3] ?? "").trim().replace(/\r?\n/g, eol);
  return { found: true, modified: Boolean(expected && sha256(inner) !== expected), re };
}

/** 安全追加或更新 AGENTS.md 中的带边界与哈希标记块；用户改过块内内容时拒绝覆盖原块 */
export function upsertMarkedBlock(rawText, content) {
  const { bom, body } = stripBom(rawText);
  const eol = rawText ? detectEol(body) : "\n";
  const normalizedContent = content.trim().replace(/\r?\n/g, eol);
  const hash = sha256(normalizedContent);
  const block = `${RULE_BEGIN_PREFIX} ver=${PLUGIN_VERSION} sha=${hash} -->${eol}${normalizedContent}${eol}${RULE_END}`;

  const info = inspectMarkedBlock(rawText);
  if (info.found) {
    if (info.modified) {
      throw new Error("AGENTS.md 中的 multi-model-team 规则块已被手工修改，已中止覆盖以保护你的改动。");
    }
    return bom + body.replace(info.re, () => block);
  }
  const trimmed = body.replace(/(?:\r?\n)+$/, "");
  return bom + (trimmed ? `${trimmed}${eol}${eol}${block}${eol}` : `${block}${eol}`);
}

/** 仅当标记块内容哈希未被用户手动改写时安全移除；否则保留原块并回报 modified=true */
export function removeMarkedBlock(rawText) {
  const { bom, body } = stripBom(rawText);
  const eol = detectEol(body);
  const info = inspectMarkedBlock(rawText);
  if (!info.found) return { text: rawText, removed: false, modified: false };
  if (info.modified) return { text: rawText, removed: false, modified: true };
  const stripped = body.replace(info.re, "").replace(/(?:\r?\n){3,}/g, `${eol}${eol}`).trimEnd();
  return { text: stripped ? `${bom}${stripped}${eol}` : bom, removed: true, modified: false };
}

/** B3 修复：严格权限的独占原子写（flag: "wx"，默认 0o600，保留原文件更严格权限并拒绝向符号链接写入） */
function atomicWriteSecure(filePath, content, defaultMode = 0o600) {
  mkdirSync(dirname(filePath), { recursive: true });
  let mode = defaultMode;
  if (existsSync(filePath)) {
    const lst = lstatSync(filePath);
    if (lst.isSymbolicLink()) {
      throw new Error(`目标文件是符号链接，为防路径篡改已拒绝写入：${filePath}`);
    }
    mode = lst.mode & 0o777;
    if (defaultMode === 0o600) {
      mode = mode & 0o600;
      if ((mode & 0o600) === 0) mode = 0o600;
    }
  }
  const tmp = `${filePath}.m3t-tmp-${process.pid}-${Date.now()}`;
  writeFileSync(tmp, content, { encoding: "utf8", flag: "wx", mode });
  try {
    chmodSync(tmp, mode);
  } catch {
    /* Windows ignores POSIX chmod bits */
  }
  renameSync(tmp, filePath);
}

function backupFileSecure(filePath) {
  if (!existsSync(filePath)) return null;
  const lst = lstatSync(filePath);
  if (lst.isSymbolicLink()) {
    throw new Error(`配置文件是符号链接，已中止备份与修改：${filePath}`);
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const bak = `${filePath}.m3t-backup-${stamp}`;
  copyFileSync(filePath, bak);
  try {
    chmodSync(bak, (lst.mode & 0o600) || 0o600);
  } catch {
    /* ignore on Windows */
  }
  return bak;
}

function runtimeFiles(repoRoot) {
  return [
    { src: join(repoRoot, "dist", "server.mjs"), rel: "server.mjs" },
    { src: join(repoRoot, "dist", "dashboard.html"), rel: "dashboard.html" },
    { src: join(repoRoot, "dist", "dashboard-server.mjs"), rel: "dashboard-server.mjs" },
  ];
}

export async function smokeTestMcpServer(nodePath, serverPath, dataDir) {
  return new Promise((resolvePromise) => {
    const child = spawn(nodePath, [serverPath, "--data-dir", dataDir], {
      env: { ...process.env, M3T_HOST: "codex", M3T_DEPTH: "0", M3T_OPEN_BROWSER: "0" },
      stdio: ["pipe", "pipe", "pipe"],
      windowsHide: true,
      shell: false,
    });
    let buffer = "";
    let stderr = "";
    let settled = false;
    const finish = (res) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { child.kill(); } catch { /* ignore */ }
      resolvePromise(res);
    };
    const timer = setTimeout(() => finish({ ok: false, error: "MCP 冒烟测试超时", stderr }), 8000);

    child.stderr.on("data", (d) => { stderr += d.toString("utf8"); });
    child.stdout.on("data", (d) => {
      buffer += d.toString("utf8");
      // 仅解析完整换行后的 JSON 行，保留末尾未完整片段防止误判协议污染
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const msg = JSON.parse(line);
          if (msg.id === 2 && msg.result?.tools) {
            const names = msg.result.tools.map((t) => t.name);
            finish({ ok: true, tools: names, stderr });
            return;
          }
        } catch {
          finish({ ok: false, error: "MCP stdout 出现非 JSON 污染：" + line.slice(0, 120), stderr });
          return;
        }
      }
    });
    child.on("error", (err) => finish({ ok: false, error: err.message, stderr }));

    const initMsg = JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "m3t-doctor", version: "1.0.0" } },
    });
    const listMsg = JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list", params: {} });
    child.stdin.write(initMsg + "\n");
    child.stdin.write(JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) + "\n");
    child.stdin.write(listMsg + "\n");
  });
}

function resolveCodexBinary() {
  if (process.platform !== "win32") return "codex";
  const where = spawnSync(join(process.env.SystemRoot || "C:\\Windows", "System32", "where.exe"), ["codex"], {
    encoding: "utf8",
    windowsHide: true,
    shell: false,
  });
  if (where.status === 0 && where.stdout) {
    const lines = where.stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const exe = lines.find((l) => /\.exe$/i.test(l));
    if (exe) return exe;
    const cmd = lines.find((l) => /\.(cmd|bat)$/i.test(l));
    if (cmd) return cmd;
  }
  return "codex";
}

function tryCodexCli(args, codexHome) {
  try {
    const bin = resolveCodexBinary();
    const isBatch = process.platform === "win32" && /\.(cmd|bat)$/i.test(bin);
    const res = isBatch
      ? spawnSync(
          join(process.env.SystemRoot || "C:\\Windows", "System32", "cmd.exe"),
          ["/d", "/c", bin, ...args],
          { env: { ...process.env, CODEX_HOME: codexHome }, encoding: "utf8", windowsHide: true, shell: false, timeout: 15_000 },
        )
      : spawnSync(bin, args, {
          env: { ...process.env, CODEX_HOME: codexHome },
          encoding: "utf8",
          windowsHide: true,
          shell: false,
          timeout: 15_000,
        });
    return { ok: res.status === 0, stdout: res.stdout ?? "", stderr: res.stderr ?? "", status: res.status };
  } catch (err) {
    return { ok: false, stdout: "", stderr: String(err), status: -1 };
  }
}

const VALID_SHA_RE = /^[a-f0-9]{16}$/;
const ALLOWED_SKILL_FILES = new Set(["SKILL.md"]);
const ALLOWED_RUNTIME_FILES = new Set(["server.mjs", "dashboard.html", "dashboard-server.mjs"]);

function isSafeManagedFilename(rel, allowedSet) {
  if (typeof rel !== "string" || !allowedSet.has(rel)) return false;
  if (rel.includes("/") || rel.includes("\\") || rel.includes("..")) return false;
  return true;
}

/** 仅按严格白名单与非空 16 位哈希校验逐个删除明确归属本插件的文件，彻底拦截路径越界、符号链接和篡改清单 */
export function removeManagedFiles(dirPath, manifestFilename, allowedSet, dryRun = false) {
  const manifestPath = join(dirPath, manifestFilename);
  if (!existsSync(manifestPath)) return { removedFiles: [], skipped: true, keptUserFiles: [] };
  if (lstatSync(manifestPath).isSymbolicLink()) return { removedFiles: [], skipped: true, keptUserFiles: [] };
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    return { removedFiles: [], skipped: true, keptUserFiles: [] };
  }
  if (manifest?.plugin !== SERVER_NAME || typeof manifest.files !== "object" || !manifest.files || Array.isArray(manifest.files)) {
    return { removedFiles: [], skipped: true, keptUserFiles: [] };
  }

  // 先全量校验清单条目的合法性，任意一条越界或空哈希即中止整批删除
  const entries = Object.entries(manifest.files);
  for (const [rel, expectedSha] of entries) {
    if (!isSafeManagedFilename(rel, allowedSet) || typeof expectedSha !== "string" || !VALID_SHA_RE.test(expectedSha)) {
      return { removedFiles: [], skipped: true, keptUserFiles: [] };
    }
  }

  const removedFiles = [];
  const keptUserFiles = [];
  for (const [rel, expectedSha] of entries) {
    const full = join(dirPath, rel);
    if (!existsSync(full)) continue;
    if (lstatSync(full).isSymbolicLink()) {
      keptUserFiles.push(full);
      continue;
    }
    const actualSha = sha256(readFileSync(full, "utf8"));
    if (actualSha !== expectedSha) {
      keptUserFiles.push(full);
      continue;
    }
    removedFiles.push(full);
    if (!dryRun) rmSync(full, { force: true });
  }
  removedFiles.push(manifestPath);
  if (!dryRun) {
    rmSync(manifestPath, { force: true });
    try {
      if (readdirSync(dirPath).length === 0) rmdirSync(dirPath);
    } catch {
      /* keep non-empty dir */
    }
  }
  return { removedFiles, skipped: false, keptUserFiles };
}

/** 安装前检查已有目标文件归属与旧清单哈希，防止重装静默覆盖用户手工修改过的文件 */
function assertNoUnmanagedOverwrite(dirPath, manifestFilename, targetRelNames, force) {
  if (!existsSync(dirPath) || force) return;
  const manifestPath = join(dirPath, manifestFilename);
  let oldHashes = null;
  if (existsSync(manifestPath) && !lstatSync(manifestPath).isSymbolicLink()) {
    try {
      const parsed = JSON.parse(readFileSync(manifestPath, "utf8"));
      if (parsed?.plugin === SERVER_NAME && parsed.files && typeof parsed.files === "object") {
        oldHashes = parsed.files;
      }
    } catch {
      oldHashes = null;
    }
  }
  for (const rel of targetRelNames) {
    const full = join(dirPath, rel);
    if (!existsSync(full)) continue;
    if (lstatSync(full).isSymbolicLink()) {
      throw new Error(`目标文件为符号链接，已中止覆盖：${full}`);
    }
    const expected = oldHashes?.[rel];
    if (typeof expected !== "string" || !VALID_SHA_RE.test(expected)) {
      throw new Error(`目标文件已存在且不属于本插件托管范围：${full}。如需覆盖请加 --force。`);
    }
    const actual = sha256(readFileSync(full, "utf8"));
    if (actual !== expected) {
      throw new Error(`检测到你已手工修改过 ${full}，为防覆盖已中止安装。如需强制覆盖请加 --force。`);
    }
  }
}

export async function installCodex(opts = {}) {
  const repoRoot = opts.repoRoot ?? REPO_ROOT;
  const codexHome = resolveCodexHome(opts.codexHome);
  const dataDir = resolveSharedDataDir(opts.dataDir);
  const runtimeDir = join(dataDir, "codex-runtime");
  const runtimeManifestPath = join(runtimeDir, ".m3t-runtime-manifest.json");
  const configPath = join(codexHome, "config.toml");
  const skillSrc = join(repoRoot, "codex", "skills", SKILL_NAME, "SKILL.md");
  const skillDir = join(codexHome, "skills", SKILL_NAME);
  const manifestPath = join(skillDir, ".m3t-manifest.json");
  const agentsPath = join(codexHome, "AGENTS.md");
  const rulesTemplatePath = join(repoRoot, "codex", "AGENTS.codex.md");
  const nodePath = opts.nodePath ?? process.execPath;

  if (Number(process.versions.node.split(".")[0]) < 20) {
    throw new Error("请先安装 Node.js 20 或更高版本");
  }

  const reqFiles = runtimeFiles(repoRoot);
  const missing = reqFiles.filter((f) => !existsSync(f.src)).map((f) => f.rel);
  if (!existsSync(skillSrc)) missing.push(`codex/skills/${SKILL_NAME}/SKILL.md`);
  if (missing.length) {
    throw new Error("缺少构建产物：" + missing.join("、") + "。请先在项目目录运行 npm run build。");
  }

  if (existsSync(skillDir) && !existsSync(manifestPath) && !opts.force) {
    throw new Error(`目标技能目录已存在且不属于本插件：${skillDir}。如需覆盖请加 --force。`);
  }
  assertNoUnmanagedOverwrite(skillDir, ".m3t-manifest.json", ["SKILL.md"], Boolean(opts.force));
  assertNoUnmanagedOverwrite(
    runtimeDir,
    ".m3t-runtime-manifest.json",
    reqFiles.map((f) => f.rel),
    Boolean(opts.force),
  );

  const serverPath = join(runtimeDir, "server.mjs");
  const plan = {
    codexHome,
    dataDir,
    runtimeDir,
    configPath,
    skillDir,
    withRules: Boolean(opts.withRules),
    agentsPath: opts.withRules ? agentsPath : null,
  };
  if (opts.dryRun) {
    return { dryRun: true, plan };
  }

  // 1. 落地独立运行时文件到 <dataDir>/codex-runtime/ 并写入归属哈希清单
  mkdirSync(runtimeDir, { recursive: true });
  const runtimeHashes = {};
  for (const f of reqFiles) {
    const dest = join(runtimeDir, f.rel);
    const content = readFileSync(f.src, "utf8");
    runtimeHashes[f.rel] = sha256(content);
    atomicWriteSecure(dest, content, 0o644);
  }
  atomicWriteSecure(
    runtimeManifestPath,
    JSON.stringify({ plugin: SERVER_NAME, version: PLUGIN_VERSION, files: runtimeHashes }, null, 2) + "\n",
    0o644,
  );

  // 2. 备份并结构化更新 ~/.codex/config.toml（严格保留权限 0o600、注释与多行字符串）
  mkdirSync(codexHome, { recursive: true });
  const backupPath = backupFileSecure(configPath);
  let usedCli = false;
  if (!opts.skipCodexCli) {
    tryCodexCli(["mcp", "remove", SERVER_NAME], codexHome);
    const cliAdd = tryCodexCli(
      [
        "mcp", "add", SERVER_NAME,
        "--env", "M3T_HOST=codex",
        "--env", "M3T_OPEN_BROWSER=1",
        "--", nodePath, serverPath, "--data-dir", dataDir,
      ],
      codexHome,
    );
    usedCli = cliAdd.ok;
  }
  const existingToml = existsSync(configPath) ? readFileSync(configPath, "utf8") : "";
  const nextToml = upsertTomlMcpSection(existingToml, { nodePath, serverPath, dataDir });
  atomicWriteSecure(configPath, nextToml, 0o600);

  // 3. 安装 Codex 专版 Skill（附带逐文件哈希清单防误删）
  mkdirSync(skillDir, { recursive: true });
  const skillText = readFileSync(skillSrc, "utf8");
  atomicWriteSecure(join(skillDir, "SKILL.md"), skillText, 0o644);
  atomicWriteSecure(
    manifestPath,
    JSON.stringify({ plugin: SERVER_NAME, version: PLUGIN_VERSION, files: { "SKILL.md": sha256(skillText) } }, null, 2) + "\n",
    0o644,
  );

  // 4. 仅当显式 --with-rules 时安全追加标记块到 AGENTS.md
  let rulesUpdated = false;
  if (opts.withRules) {
    const template = readFileSync(rulesTemplatePath, "utf8");
    const existingAgents = existsSync(agentsPath) ? readFileSync(agentsPath, "utf8") : "";
    const nextAgents = upsertMarkedBlock(existingAgents, template);
    backupFileSecure(agentsPath);
    atomicWriteSecure(agentsPath, nextAgents, 0o644);
    rulesUpdated = true;
  }

  const smoke = opts.skipSmoke ? { ok: true, tools: [] } : await smokeTestMcpServer(nodePath, serverPath, dataDir);
  if (!smoke.ok) {
    throw new Error("安装完成但 MCP 冒烟自检失败：" + smoke.error);
  }

  return { ok: true, plan, backupPath, usedCli, rulesUpdated, tools: smoke.tools };
}

export async function uninstallCodex(opts = {}) {
  const codexHome = resolveCodexHome(opts.codexHome);
  const dataDir = resolveSharedDataDir(opts.dataDir);
  const configPath = join(codexHome, "config.toml");
  const skillDir = join(codexHome, "skills", SKILL_NAME);
  const agentsPath = join(codexHome, "AGENTS.md");
  const runtimeDir = join(dataDir, "codex-runtime");
  const dryRun = Boolean(opts.dryRun);

  const actions = {
    dryRun,
    removedFromConfig: false,
    removedSkill: false,
    removedRuntime: false,
    removedRules: false,
    rulesModifiedSkipped: false,
    keptUserFiles: [],
    purgedEntries: [],
  };

  // 1. 优雅关闭可能运行中的回环面板进程（直接通过 HTTP /shutdown 校验 adminToken，零模块导入副作用）
  if (!dryRun) {
    const runtimeInfoPath = join(dataDir, "runtime", "dashboard.json");
    if (existsSync(runtimeInfoPath)) {
      try {
        const info = JSON.parse(readFileSync(runtimeInfoPath, "utf8"));
        if (info?.port && info?.adminToken) {
          const ctrl = new AbortController();
          const t = setTimeout(() => ctrl.abort(), 2000);
          try {
            await fetch(`http://127.0.0.1:${info.port}/shutdown`, {
              method: "POST",
              headers: { Authorization: `Bearer ${info.adminToken}` },
              signal: ctrl.signal,
            });
          } finally {
            clearTimeout(t);
          }
        }
      } catch {
        /* ignore */
      }
    }
  }

  // 2. 移除 config.toml 中本插件表段（先备份）
  if (existsSync(configPath)) {
    const current = readFileSync(configPath, "utf8");
    const { text, removed } = removeTomlMcpSection(current);
    if (removed) {
      actions.removedFromConfig = true;
      if (!dryRun) {
        backupFileSecure(configPath);
        if (!opts.skipCodexCli) tryCodexCli(["mcp", "remove", SERVER_NAME], codexHome);
        const latest = readFileSync(configPath, "utf8");
        const cleaned = removeTomlMcpSection(latest);
        if (cleaned.removed) atomicWriteSecure(configPath, cleaned.text, 0o600);
      }
    }
  }

  // 3. 按清单白名单与严格哈希精确移除本插件 Skill 文件（保留用户新增或修改的文件）
  const skillClean = removeManagedFiles(skillDir, ".m3t-manifest.json", ALLOWED_SKILL_FILES, dryRun);
  actions.removedSkill = !skillClean.skipped && skillClean.removedFiles.length > 0;
  actions.keptUserFiles.push(...skillClean.keptUserFiles);

  // 4. 若 AGENTS.md 含未修改的本插件标记块则移除；用户改过则保留
  if (existsSync(agentsPath)) {
    const raw = readFileSync(agentsPath, "utf8");
    const res = removeMarkedBlock(raw);
    if (res.removed) {
      actions.removedRules = true;
      if (!dryRun) {
        backupFileSecure(agentsPath);
        atomicWriteSecure(agentsPath, res.text, 0o644);
      }
    } else if (res.modified) {
      actions.rulesModifiedSkipped = true;
    }
  }

  // 5. 按清单白名单与严格哈希精确移除本插件运行时文件
  const rtClean = removeManagedFiles(runtimeDir, ".m3t-runtime-manifest.json", ALLOWED_RUNTIME_FILES, dryRun);
  actions.removedRuntime = !rtClean.skipped && rtClean.removedFiles.length > 0;
  actions.keptUserFiles.push(...rtClean.keptUserFiles);

  // 6. --purge-data：仅校验并精确删除本插件自有文件与记录对应输出，绝不盲目递归删除用户目录！
  if (opts.purgeData && existsSync(dataDir)) {
    const safeDeleteFile = (p) => {
      if (!existsSync(p) || lstatSync(p).isSymbolicLink()) return;
      actions.purgedEntries.push(p);
      if (!dryRun) rmSync(p, { force: true });
    };
    const tryRemoveEmptyDir = (d) => {
      if (dryRun || !existsSync(d)) return;
      try {
        if (readdirSync(d).length === 0) rmdirSync(d);
      } catch {
        /* keep non-empty dir */
      }
    };

    // 仅当 config.json 确认为有效 multi-model-team 结构时才清理
    const cfgPath = join(dataDir, "config.json");
    if (existsSync(cfgPath) && !lstatSync(cfgPath).isSymbolicLink()) {
      try {
        const parsed = JSON.parse(readFileSync(cfgPath, "utf8"));
        if (parsed && Array.isArray(parsed.members) && parsed.roles && typeof parsed.roles === "object") {
          safeDeleteFile(cfgPath);
        }
      } catch {
        /* 非本插件 JSON，保留不动 */
      }
    }

    // 仅按 history.jsonl 中记录的合法 ID 清理 outputs/<id>.txt，再删除 history.jsonl
    const histPath = join(dataDir, "history.jsonl");
    const outputsDir = join(dataDir, "outputs");
    if (existsSync(histPath) && !lstatSync(histPath).isSymbolicLink()) {
      try {
        const lines = readFileSync(histPath, "utf8").split(/\r?\n/).filter(Boolean);
        for (const line of lines) {
          try {
            const rec = JSON.parse(line);
            if (typeof rec?.id === "string" && /^[\w-]{1,80}$/.test(rec.id)) {
              safeDeleteFile(join(outputsDir, `${rec.id}.txt`));
            }
          } catch {
            /* skip malformed line */
          }
        }
      } catch {
        /* ignore */
      }
      safeDeleteFile(histPath);
    }

    // 仅清理已知锁文件与精确运行时文件
    safeDeleteFile(join(dataDir, "config.lock"));
    safeDeleteFile(join(dataDir, "dashboard.lock"));
    safeDeleteFile(join(dataDir, "runtime", "dashboard.json"));
    safeDeleteFile(join(dataDir, "runtime", "dashboard-url.txt"));

    tryRemoveEmptyDir(outputsDir);
    tryRemoveEmptyDir(join(dataDir, "runtime"));
    tryRemoveEmptyDir(dataDir);
  }

  return { ok: true, ...actions };
}

function hasRegisteredServerInToml(configPath) {
  if (!existsSync(configPath)) return false;
  const raw = readFileSync(configPath, "utf8");
  const { body } = stripBom(raw);
  let state = { multiline: null };
  for (const line of body.split(/\r?\n/)) {
    if (!state.multiline) {
      const header = parseTomlTableHeader(line);
      if (header && header.keys.length === 2 && header.keys[0] === "mcp_servers" && header.keys[1] === SERVER_NAME) {
        return true;
      }
    }
    state = advanceTomlLineState(line, state);
  }
  return false;
}

export async function doctorCodex(opts = {}) {
  const codexHome = resolveCodexHome(opts.codexHome);
  const dataDir = resolveSharedDataDir(opts.dataDir);
  const configPath = join(codexHome, "config.toml");
  const serverPath = join(dataDir, "codex-runtime", "server.mjs");
  const dashServerPath = join(dataDir, "codex-runtime", "dashboard-server.mjs");
  const skillPath = join(codexHome, "skills", SKILL_NAME, "SKILL.md");

  const hasConfig = hasRegisteredServerInToml(configPath);
  const hasRuntime = existsSync(serverPath) && existsSync(dashServerPath);
  const hasSkill = existsSync(skillPath);

  let dataDirWritable = false;
  try {
    mkdirSync(dataDir, { recursive: true });
    const probe = join(dataDir, `.doctor-write-${process.pid}.tmp`);
    writeFileSync(probe, "ok", { encoding: "utf8", flag: "wx", mode: 0o600 });
    rmSync(probe, { force: true });
    dataDirWritable = true;
  } catch {
    dataDirWritable = false;
  }

  const smoke = hasRuntime ? await smokeTestMcpServer(process.execPath, serverPath, dataDir) : { ok: false, error: "运行时未安装" };
  const cliCheck = opts.skipCodexCli ? { ok: true, stdout: SERVER_NAME } : tryCodexCli(["mcp", "get", SERVER_NAME], codexHome);
  const registeredInCli = cliCheck.ok && cliCheck.stdout.includes(SERVER_NAME);

  return {
    ok: hasConfig && registeredInCli && hasRuntime && hasSkill && dataDirWritable && smoke.ok,
    codexHome,
    dataDir,
    checks: {
      nodeVersion: process.version,
      configRegistered: hasConfig,
      cliMcpListRegistered: registeredInCli,
      runtimeInstalled: hasRuntime,
      skillInstalled: hasSkill,
      dataDirWritable,
      mcpSmokeOk: smoke.ok,
      mcpTools: smoke.tools ?? [],
      mcpError: smoke.ok ? null : smoke.error,
    },
  };
}

export function parseCliArgs(argv) {
  const cmd = argv[0] && !argv[0].startsWith("-") ? argv[0] : "install";
  const rest = argv[0] && !argv[0].startsWith("-") ? argv.slice(1) : argv;
  const opts = {};
  const requireDirValue = (flag, val) => {
    if (!val || !val.trim() || val.startsWith("-")) {
      throw new Error(`参数 ${flag} 缺少有效的目录路径（不能省略或直接跟下一个选项）`);
    }
    return val;
  };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--help" || a === "-h") opts.help = true;
    else if (a === "--dry-run") opts.dryRun = true;
    else if (a === "--with-rules") opts.withRules = true;
    else if (a === "--force") opts.force = true;
    else if (a === "--purge-data") opts.purgeData = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--codex-home") opts.codexHome = requireDirValue(a, rest[++i]);
    else if (a.startsWith("--codex-home=")) opts.codexHome = requireDirValue("--codex-home", a.slice("--codex-home=".length));
    else if (a === "--data-dir") opts.dataDir = requireDirValue(a, rest[++i]);
    else if (a.startsWith("--data-dir=")) opts.dataDir = requireDirValue("--data-dir", a.slice("--data-dir=".length));
    else throw new Error("未知参数：" + a);
  }
  return { cmd, opts };
}

async function runCli() {
  const { cmd, opts } = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    console.log([
      "Multi-Model Team v3.0 · Codex 宿主安装工具",
      "用法：",
      "  node scripts/install-codex.mjs install [--with-rules] [--dry-run] [--force] [--codex-home <dir>] [--data-dir <dir>]",
      "  node scripts/install-codex.mjs uninstall [--dry-run] [--purge-data] [--codex-home <dir>] [--data-dir <dir>]",
      "  node scripts/install-codex.mjs doctor [--codex-home <dir>] [--data-dir <dir>] [--json]",
    ].join("\n"));
    return;
  }

  if (cmd === "install") {
    const res = await installCodex(opts);
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
      return;
    }
    if (res.dryRun) {
      console.log("[dry-run] 计划安装路径：", JSON.stringify(res.plan, null, 2));
      return;
    }
    console.log("Multi-Model Team v3.0 已成功安装到 Codex 宿主！");
    console.log("  Codex 配置：" + res.plan.configPath + (res.backupPath ? `（已备份原文件至 ${res.backupPath}）` : ""));
    console.log("  运行时目录：" + res.plan.runtimeDir);
    console.log("  协同技能：" + res.plan.skillDir);
    console.log("  共享数据目录：" + res.plan.dataDir + "（与 Antigravity / DSH 共用同一套配置与历史）");
    console.log("  AGENTS.md：" + (res.rulesUpdated ? "已安全追加隔离标记块" : "保持原样未修改"));
    console.log(`  MCP 冒烟自检通过：已暴露 ${res.tools.length} 个工具（${res.tools.join(", ")}）`);
    console.log("请重启 Codex CLI / Codex 桌面版，直接说「打开多模型协同面板」或「查看当前多模型状态」即可开始协同！");
  } else if (cmd === "uninstall") {
    const res = await uninstallCodex(opts);
    if (opts.json) console.log(JSON.stringify(res, null, 2));
    else console.log(res.dryRun ? "[dry-run] 拟执行卸载动作：" : "已完成 Codex 宿主卸载：", res);
  } else if (cmd === "doctor") {
    const res = await doctorCodex(opts);
    if (opts.json) {
      console.log(JSON.stringify(res, null, 2));
    } else {
      console.log("Codex 宿主自检结果：" + (res.ok ? "全部正常 ✓" : "发现异常 ✗"));
      for (const [k, v] of Object.entries(res.checks)) {
        console.log(`  ${k}: ${Array.isArray(v) ? v.join(", ") : String(v)}`);
      }
    }
    if (!res.ok) process.exitCode = 1;
  } else {
    throw new Error("不支持的子命令：" + cmd + "（可用 install / uninstall / doctor）");
  }
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(__filename)) {
  runCli().catch((err) => {
    console.error("执行失败：" + (err instanceof Error ? err.message : String(err)));
    process.exitCode = 1;
  });
}
