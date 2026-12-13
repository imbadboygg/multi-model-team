#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const PLUGIN_NAME = "multi-model-team";
const files = [
  "plugin.json", "mcp_config.json", "assets", "rules", "skills", "dist/server.mjs",
  "dist/dashboard.html", "dist/dashboard-server.mjs", "dist/add-subscription.mjs", "scripts/add-subscription.mjs",
  "README.md", "README.en.md", "LICENSE",
];

function assertSafeTarget(target) {
  if (!existsSync(target)) return;
  const entries = readdirSync(target);
  if (entries.length === 0) return;
  const manifestPath = join(target, "plugin.json");
  if (!existsSync(manifestPath)) {
    throw new Error("目标目录非空且不含 plugin.json，已中止安装以防覆盖您的已有文件：" + target);
  }
  let manifest;
  try {
    manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  } catch {
    throw new Error("目标目录中的 plugin.json 无法解析，已中止安装以防误覆盖：" + target);
  }
  if (manifest?.name !== PLUGIN_NAME) {
    throw new Error("目标目录属于其他插件（" + String(manifest?.name ?? "unknown") + "），已中止安装。");
  }
}

async function install(args) {
  if (args.includes("--help") || args.includes("-h")) {
    console.log("用法  node scripts/install.mjs [--target <安装目录>]");
    return;
  }
  if (Number(process.versions.node.split(".")[0]) < 20) throw new Error("请先安装 Node.js 20 或更高版本");
  let target = join(homedir(), ".gemini", "config", "plugins", PLUGIN_NAME);
  if (args.length) {
    const dir = args[0] === "--target" ? args[1] : args[0]?.match(/^--target=(.+)$/)?.[1];
    if (!dir?.trim() || dir.startsWith("--") || args.length !== (args[0] === "--target" ? 2 : 1)) {
      throw new Error("用法  node scripts/install.mjs [--target <安装目录>]");
    }
    target = resolve(dir);
  }
  const missing = files.filter(file => !existsSync(join(root, file)));
  if (missing.length) throw new Error("缺少 " + missing.join("、") + "。请使用完整发行包或在源码目录运行 npm run build。");

  assertSafeTarget(target);
  mkdirSync(dirname(target), { recursive: true });

  const sameDir = existsSync(target) && realpathSync(root) === realpathSync(target);
  if (!sameDir) {
    const stamp = `${process.pid}-${Date.now()}`;
    const staging = join(dirname(target), `.${PLUGIN_NAME}-staging-${stamp}`);
    const backup = join(dirname(target), `.${PLUGIN_NAME}-backup-${stamp}`);
    const hadTarget = existsSync(target);
    let movedTarget = false;
    let copiedBackup = false;
    try {
      mkdirSync(staging, { recursive: true });
      for (const file of files) {
        cpSync(join(root, file), join(staging, file), { recursive: true, force: true });
      }
      for (const file of files) {
        if (!existsSync(join(staging, file))) {
          throw new Error("暂存区校验失败，缺少文件：" + file);
        }
      }
      if (hadTarget) {
        try {
          renameSync(target, backup);
          movedTarget = true;
        } catch (err) {
          const code = err?.code;
          if (code !== "EPERM" && code !== "EBUSY") throw err;
          // Windows 上宿主正在监听插件目录时不允许直接重命名目录，先完整复制备份再安全覆盖
          cpSync(target, backup, { recursive: true, force: true });
          copiedBackup = true;
        }
      }
      if (!hadTarget || movedTarget) {
        renameSync(staging, target);
      } else {
        mkdirSync(target, { recursive: true });
        for (const file of files) {
          cpSync(join(staging, file), join(target, file), { recursive: true, force: true });
        }
      }
      if (movedTarget || copiedBackup) {
        rmSync(backup, { recursive: true, force: true });
      }
    } catch (err) {
      if (movedTarget && existsSync(backup) && !existsSync(target)) {
        try { renameSync(backup, target); } catch { /* best-effort rollback */ }
      } else if (copiedBackup && existsSync(backup)) {
        try { cpSync(backup, target, { recursive: true, force: true }); } catch { /* best-effort rollback */ }
        rmSync(backup, { recursive: true, force: true });
      }
      throw err;
    } finally {
      rmSync(staging, { recursive: true, force: true });
    }
  }

  console.log("插件已安装到 " + target);
  console.log("Node.js " + process.version + " (" + process.platform + ")");
  const { getTeamStatus } = await import("../dist/server.mjs");
  const { env } = getTeamStatus();
  const flag = value => value ? "已检测到" : "未检测到";
  console.log("Codex CLI  " + (env.codexPath ?? "未找到") + "，登录信息" + flag(env.codexLoggedIn));
  console.log("Claude CLI  " + (env.claudePath ?? "未找到"));
  console.log("Claude 的 DeepSeek 配置  " + flag(env.claudeUsesDeepSeek));
  for (const [name, detected] of Object.entries(env.detectedCredentials)) {
    console.log(name + "  " + flag(detected));
  }
  for (const role of Object.values(env.roles)) {
    console.log(role.roleId + "  " + (role.activeMemberName ?? "无可用成员") + "  " + role.capabilityMode);
  }
  for (const member of env.members) {
    if (member.enabled && member.fixHint) console.log(member.name + "  " + member.fixHint);
  }
  console.log("请刷新或重启 Antigravity，在「多模型协同」面板中运行「一键连通自检」。");
}

install(process.argv.slice(2)).catch(error => {
  console.error("安装失败，" + error.message);
  process.exitCode = 1;
});
