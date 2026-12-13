import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import {
  doctorCodex,
  installCodex,
  parseCliArgs,
  removeManagedFiles,
  removeMarkedBlock,
  removeTomlMcpSection,
  uninstallCodex,
  upsertMarkedBlock,
  upsertTomlMcpSection,
  // @ts-expect-error ESM script without .d.ts
} from "../scripts/install-codex.mjs";
import { fixture, supportRestrictedPipes } from "./helpers.js";

const REPO_ROOT = resolve(import.meta.dirname, "..");

describe("Codex 安装器（TOML 词法补丁、AGENTS 标记块与端到端安装卸载）", () => {
  it("B2 回归：正确处理带引号表头 [mcp_servers.\"multi-model-team\"] 与多行字符串中的同名伪表头和空行", () => {
    const multilineNote = [
      'note = """',
      "第一段说明",
      "",
      "",
      "[mcp_servers.multi-model-team]",
      "不要破坏多行字符串内的任何内容与空行",
      '"""',
    ].join("\r\n");
    const original = [
      "\uFEFF# 用户自定义注释",
      multilineNote,
      "",
      '[mcp_servers."multi-model-team"]',
      'command = "old-node"',
      "",
      "[mcp_servers.zotero]",
      'command = "zotero-mcp"',
      "",
    ].join("\r\n");

    const updated = upsertTomlMcpSection(original, {
      nodePath: "C:\\Program Files\\nodejs\\node.exe",
      serverPath: "C:\\Users\\demo\\server.mjs",
      dataDir: "C:\\Users\\demo\\data",
    });

    assert.ok(updated.startsWith("\uFEFF"));
    assert.ok(updated.includes(multilineNote), "多行字符串与内部双空行必须逐字保留");
    assert.ok(updated.includes("[mcp_servers.zotero]"));
    assert.equal(updated.includes('command = "old-node"'), false, "旧带引号表头段必须被干净替换");
    assert.ok(updated.includes("env_vars = ["));
    assert.equal(updated.includes('M3T_DEPTH = "0"'), false, "不得写死 M3T_DEPTH=0 覆盖递归深度");

    // 重复安装严格幂等
    const twice = upsertTomlMcpSection(updated, {
      nodePath: "C:\\Program Files\\nodejs\\node.exe",
      serverPath: "C:\\Users\\demo\\server.mjs",
      dataDir: "C:\\Users\\demo\\data",
    });
    assert.equal(twice, updated);

    // 卸载干净还原且多行字符串分毫不差
    const removed = removeTomlMcpSection(twice);
    assert.equal(removed.removed, true);
    assert.ok(removed.text.includes(multilineNote));
    assert.ok(removed.text.includes("[mcp_servers.zotero]"));
    assert.equal(removed.text.includes("tool_timeout_sec"), false);
  });

  it("AGENTS.md 标记块支持安全追加与卸载，用户手工修改块内内容时拒绝覆盖和误删", () => {
    const base = "# 我的个人规则\n- 保持简洁\n";
    const added = upsertMarkedBlock(base, "## 协同规则\n- 规则 A");
    assert.ok(added.includes("# 我的个人规则"));
    assert.ok(added.includes("m3t:codex-rules:begin"));

    const cleanRemove = removeMarkedBlock(added);
    assert.equal(cleanRemove.removed, true);
    assert.equal(cleanRemove.modified, false);
    assert.equal(cleanRemove.text.trim(), base.trim());

    const editedByUser = added.replace("规则 A", "规则 A（我改过）");
    assert.throws(() => upsertMarkedBlock(editedByUser, "## 协同规则\n- 规则 B"), /已被手工修改/);
    const guarded = removeMarkedBlock(editedByUser);
    assert.equal(guarded.removed, false);
    assert.equal(guarded.modified, true);
    assert.ok(guarded.text.includes("规则 A（我改过）"));
  });

  it("B1 回归：端到端安装、dry-run 零删除、保护用户自建文件、doctor 冒烟与安全卸载", async (t) => {
    const rootDir = fixture(t);
    supportRestrictedPipes(t, rootDir);
    const codexHome = join(rootDir, "codex-home");
    const dataDir = join(rootDir, "shared-dir");
    mkdirSync(codexHome, { recursive: true });
    mkdirSync(dataDir, { recursive: true });

    const configPath = join(codexHome, "config.toml");
    const agentsPath = join(codexHome, "AGENTS.md");
    const userPreciousFile = join(dataDir, "my-precious-notes.txt");
    writeFileSync(configPath, '[mcp_servers.other]\ncommand = "echo"\n', "utf8");
    writeFileSync(agentsPath, "# 原有 AGENTS\n", "utf8");
    writeFileSync(userPreciousFile, "绝对不能被 --purge-data 删掉的用户文件", "utf8");

    const installed = await installCodex({
      repoRoot: REPO_ROOT,
      codexHome,
      dataDir,
      skipCodexCli: true,
    });
    assert.equal(installed.ok, true);
    assert.equal(installed.rulesUpdated, false);
    assert.equal(installed.tools.length, 8);
    assert.equal(readFileSync(agentsPath, "utf8"), "# 原有 AGENTS\n");

    // 在 Skill 目录放入一个用户自建参考文件，验证卸载不会递归误删
    const userSkillNote = join(codexHome, "skills", "multi-model-orchestrator", "my-note.md");
    writeFileSync(userSkillNote, "用户笔记", "utf8");

    const doc = await doctorCodex({ codexHome, dataDir, skipCodexCli: true });
    assert.equal(doc.ok, true);
    assert.equal(doc.checks.mcpTools.length, 8);

    // 1. uninstall --dry-run 绝不删除任何文件
    const dryRes = await uninstallCodex({ codexHome, dataDir, dryRun: true, purgeData: true, skipCodexCli: true });
    assert.equal(dryRes.dryRun, true);
    assert.ok(existsSync(join(codexHome, "skills", "multi-model-orchestrator", "SKILL.md")));
    assert.ok(existsSync(userPreciousFile));

    // 2. 真实卸载 + --purge-data：移除本插件全部托管文件，但 100% 保留用户自建文件！
    const removed = await uninstallCodex({ codexHome, dataDir, purgeData: true, skipCodexCli: true });
    assert.equal(removed.removedFromConfig, true);
    assert.equal(removed.removedSkill, true);
    assert.equal(removed.removedRuntime, true);
    assert.equal(existsSync(join(codexHome, "skills", "multi-model-orchestrator", "SKILL.md")), false);
    assert.ok(existsSync(userSkillNote), "Skill 目录中的用户自建文件必须保留");
    assert.ok(existsSync(userPreciousFile), "共享 dataDir 中的用户自建文件绝不能被 --purge-data 误删");
    assert.ok(readFileSync(configPath, "utf8").includes("[mcp_servers.other]"));
    assert.equal(readFileSync(configPath, "utf8").includes("[mcp_servers.multi-model-team]"), false);
  });

  it("R2 回归：防参数吞并、防清单越界/空哈希删除、拒绝 TOML 内联表破坏、重装不覆盖手改 SKILL", async (t) => {
    const rootDir = fixture(t);
    supportRestrictedPipes(t, rootDir);

    // 1. 缺失参数值必须立即报错，不能吞掉 --dry-run
    assert.throws(() => parseCliArgs(["uninstall", "--data-dir", "--dry-run"]), /缺少有效的目录路径/);
    assert.throws(() => parseCliArgs(["uninstall", "--purge-data", "--data-dir"]), /缺少有效的目录路径/);

    // 2. 恶意清单路径越界 + 空哈希必须被完整拒绝
    const victim = join(rootDir, "outside.txt");
    writeFileSync(victim, "must survive", "utf8");
    const evilDir = join(rootDir, "evil-skill");
    mkdirSync(evilDir, { recursive: true });
    writeFileSync(
      join(evilDir, ".m3t-manifest.json"),
      JSON.stringify({ plugin: "multi-model-team", files: { "../outside.txt": "" } }),
      "utf8",
    );
    const evilClean = removeManagedFiles(evilDir, ".m3t-manifest.json", new Set(["SKILL.md"]), false);
    assert.equal(evilClean.skipped, true);
    assert.ok(existsSync(victim));

    // 3. 顶层内联表 mcp_servers = { ... } 必须拒绝破坏性追加
    assert.throws(
      () =>
        upsertTomlMcpSection('mcp_servers = { other = { command = "node" } }\n', {
          nodePath: "node",
          serverPath: "server.mjs",
          dataDir: rootDir,
        }),
      /不支持分段补丁/,
    );

    // 4. 重装前检测到用户手工修改过 SKILL.md 时拒绝静默覆盖
    const codexHome = join(rootDir, "codex-reinstall");
    const dataDir = join(rootDir, "data-reinstall");
    await installCodex({ repoRoot: REPO_ROOT, codexHome, dataDir, skipCodexCli: true });
    writeFileSync(join(codexHome, "skills", "multi-model-orchestrator", "SKILL.md"), "# user edited", "utf8");
    await assert.rejects(
      () => installCodex({ repoRoot: REPO_ROOT, codexHome, dataDir, skipCodexCli: true }),
      /已手工修改/,
    );
  });
});
