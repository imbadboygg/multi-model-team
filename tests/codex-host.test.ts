import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { buildCodexArgs, hasCodexSelfMcpConfig } from "../src/core/providers/cli.js";
import { runAdvisor } from "../src/core/providers/engine.js";
import { loadConfig } from "../src/core/config.js";
import {
  clampTimeoutForHost,
  createServer,
  resolveHostMode,
  resolveRecursionDepth,
} from "../src/core/server.js";
import { fixture } from "./helpers.js";

const REPO_ROOT = resolve(import.meta.dirname, "..");

async function connectTestServer(dataDir: string, opts: Parameters<typeof createServer>[1]) {
  const server = createServer(dataDir, opts);
  const client = new Client({ name: "codex-host-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return {
    client,
    close: async () => {
      await Promise.all([client.close(), server.close()]);
    },
  };
}

describe("Codex 宿主运行层与防递归护栏", () => {
  it("resolveHostMode 与 resolveRecursionDepth 正确解析环境变量", () => {
    assert.equal(resolveHostMode({}), "antigravity");
    assert.equal(resolveHostMode({ M3T_HOST: "codex" }), "codex");
    assert.equal(resolveHostMode({ M3T_HOST: " CODEX " }), "codex");
    assert.equal(resolveRecursionDepth({}), 0);
    assert.equal(resolveRecursionDepth({ M3T_DEPTH: "1" }), 1);
    assert.equal(resolveRecursionDepth({ M3T_DEPTH: "-2" }), 0);
  });

  it("B9 回归：仅当显式启用或 Codex 已注册同名 MCP 时才禁用子进程自身 MCP，不破坏未安装用户", (t) => {
    const dir = fixture(t);
    const defaultArgs = buildCodexArgs({ model: "gpt-6.3-astra", effort: "high", readonly: true });
    assert.equal(defaultArgs.includes("mcp_servers.multi-model-team.enabled=false"), false);

    const disabledArgs = buildCodexArgs({
      model: "gpt-6.3-astra",
      effort: "high",
      readonly: true,
      disableSelfMcp: true,
    });
    const idx = disabledArgs.indexOf("mcp_servers.multi-model-team.enabled=false");
    assert.ok(idx > 0 && disabledArgs[idx - 1] === "-c");

    // 未在 config.toml 注册时返回 false；注册后且 M3T_HOST=codex 才返回 true
    assert.equal(hasCodexSelfMcpConfig({ M3T_HOST: "antigravity", CODEX_HOME: dir }), false);
    assert.equal(hasCodexSelfMcpConfig({ M3T_HOST: "codex", CODEX_HOME: dir }), false);
    writeFileSync(join(dir, "config.toml"), '[mcp_servers."multi-model-team"]\ncommand = "node"\n', "utf8");
    assert.equal(hasCodexSelfMcpConfig({ M3T_HOST: "codex", CODEX_HOME: dir }), true);
    assert.equal(hasCodexSelfMcpConfig({ M3T_HOST: "antigravity", CODEX_HOME: dir }), false);
  });

  it("B4 回归：打包后的 dist/server.mjs --help 绝不触发 dashboard-server 双入口", () => {
    const res = spawnSync(process.execPath, [join(REPO_ROOT, "dist", "server.mjs"), "--help"], {
      encoding: "utf8",
      windowsHide: true,
    });
    assert.equal(res.status, 0);
    assert.match(res.stderr, /Usage: node server\.mjs/);
    assert.equal(res.stderr.includes("dashboard-server.mjs"), false);
  });

  it("B10 回归：统一总超时预算（deadlineMs）约束整次调用与兜底链", async (t) => {
    const dataDir = fixture(t);
    assert.equal(clampTimeoutForHost(undefined, 0, "antigravity"), undefined);
    assert.equal(clampTimeoutForHost(undefined, 0, "codex", {}), 3300);
    assert.equal(clampTimeoutForHost(9999, 0, "codex", { M3T_HOST_TIMEOUT_CAP_SEC: "1200" }), 1200);

    const config = loadConfig(dataDir);
    const expired = await runAdvisor({
      config,
      dataDir,
      task: "验证总预算耗尽停止兜底",
      deadlineMs: Date.now() - 1000,
    });
    assert.equal(expired.record.status, "timeout");
    assert.match(expired.output, /总超时上限|不可用|失败/);
  });

  it("M3T_HOST=codex 仅暴露 8 个对外协同工具，隐藏 7 个 app_* 内部写接口", async (t) => {
    const dataDir = fixture(t);
    const agy = await connectTestServer(dataDir, { hostMode: "antigravity", depth: 0 });
    const codex = await connectTestServer(dataDir, { hostMode: "codex", depth: 0 });
    try {
      const agyTools = (await agy.client.listTools()).tools.map((tool) => tool.name);
      const codexTools = (await codex.client.listTools()).tools.map((tool) => tool.name);
      assert.equal(agyTools.length, 15);
      assert.equal(codexTools.length, 8);
      assert.equal(codexTools.some((name) => name.startsWith("app_")), false);
      for (const required of [
        "open_dashboard",
        "get_team_status",
        "ask_advisor",
        "delegate_work",
        "review_changes",
      ]) {
        assert.ok(codexTools.includes(required), `missing ${required}`);
      }
    } finally {
      await agy.close();
      await codex.close();
    }
  });

  it("M3T_DEPTH >= 1 时直接拦截 ask_advisor / delegate_work / review_changes，仅放行只读状态", async (t) => {
    const dataDir = fixture(t);
    const conn = await connectTestServer(dataDir, { hostMode: "codex", depth: 1 });
    try {
      const adv = await conn.client.callTool({ name: "ask_advisor", arguments: { task: "测试递归拦截" } });
      assert.equal(adv.isError, true);
      assert.match(JSON.stringify(adv.content), /递归深度保护/);

      const wrk = await conn.client.callTool({
        name: "delegate_work",
        arguments: { workdir: dataDir, task: "测试递归拦截" },
      });
      assert.equal(wrk.isError, true);

      const rev = await conn.client.callTool({ name: "review_changes", arguments: { repoDir: dataDir } });
      assert.equal(rev.isError, true);

      const st = await conn.client.callTool({ name: "get_team_status", arguments: {} });
      assert.notEqual(st.isError, true);
    } finally {
      await conn.close();
    }
  });
});
