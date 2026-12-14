import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import { runNode } from "./helpers.js";
import test from "node:test";
import { appendRun } from "../src/core/store.js";
import {
  API_PREFIX,
  apply as applyDshPlugin,
  buildDshSystemPrompt,
  buildDshTools,
  createDshApiHandler,
  DEFAULT_DSH_CONFIG,
  ensureDshConfig,
  getDshDashboardState,
  resolveDshDataDir,
} from "../src/dsh/index.js";

function mockReqRes(opts: { method?: string; url: string; host?: string; body?: string }) {
  const req = Object.assign(new PassThrough(), {
    method: opts.method ?? "GET",
    url: opts.url,
    headers: { host: opts.host ?? "127.0.0.1:4321" },
  }) as unknown as IncomingMessage;
  if (opts.body !== undefined) {
    (req as unknown as PassThrough).end(opts.body);
  } else {
    (req as unknown as PassThrough).end();
  }

  let statusCode = 200;
  let body = "";
  const res = Object.assign(new EventEmitter(), {
    writeHead(code: number) { statusCode = code; return res; },
    end(chunk?: string) { if (chunk) body += chunk; res.emit("finish"); },
  }) as unknown as ServerResponse;

  return { req, res, read: () => ({ statusCode, json: JSON.parse(body || "{}") }) };
}

test("DSH data dir and initial seed config are isolated from Antigravity", () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-dsh-"));
  try {
    assert.equal(resolveDshDataDir(dir), dir);
    ensureDshConfig(dir);
    const saved = JSON.parse(readFileSync(join(dir, "config.json"), "utf8"));
    assert.equal(saved.version, 2);
    assert.equal(saved.roles.advisor.candidates[0], DEFAULT_DSH_CONFIG.roles.advisor.candidates[0]);
    const prompt = buildDshSystemPrompt(dir);
    assert.match(prompt, /ask_advisor/);
    assert.match(prompt, /delegate_work/);
    assert.match(prompt, /review_changes/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("DSH tool definitions declare valid JSON schemas and renderers", async () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-dsh-tools-"));
  try {
    const tools = buildDshTools(dir);
    assert.deepEqual(tools.map(t => t.name), ["ask_advisor", "delegate_work", "review_changes", "get_team_status"]);
    for (const tool of tools) {
      assert.equal(tool.parameters.type, "object");
      assert.equal(tool.output.schema.type, "object");
      assert.equal(typeof tool.output.render, "function");
      assert.ok(tool.timeoutMs > 0);
    }
    const statusTool = tools.find(t => t.name === "get_team_status")!;
    const val = await statusTool.execute({});
    assert.equal(val.dataDir, dir);
    const rendered = statusTool.output.render({}, val);
    assert.equal(rendered[0].type, "text");
    assert.match(rendered[0].text, /advisor:/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("DSH Web API enforces fail-closed trust fence, optimistic config lock, redaction, and clear confirm", async () => {
  const dir = mkdtempSync(join(tmpdir(), "m3t-dsh-api-"));
  try {
    // 1. 无 peer 且无 connection 服务时 fail-closed 返回 503
    const noConnHandler = createDshApiHandler(dir, () => undefined);
    const r503 = mockReqRes({ url: `${API_PREFIX}/state` });
    await noConnHandler(r503.req, r503.res);
    assert.equal(r503.read().statusCode, 503);

    // 1b. 新版 DSH (v44+) 通过 auth:"required" 传入已认证 peer 时放行；peer.signal 已取消返回 401
    const peerOk = new AbortController();
    const rPeer200 = mockReqRes({ url: `${API_PREFIX}/state` });
    await noConnHandler(rPeer200.req, rPeer200.res, { signal: peerOk.signal });
    assert.equal(rPeer200.read().statusCode, 200);

    const peerAborted = new AbortController();
    peerAborted.abort();
    const rPeer401 = mockReqRes({ url: `${API_PREFIX}/state` });
    await noConnHandler(rPeer401.req, rPeer401.res, { signal: peerAborted.signal });
    assert.equal(rPeer401.read().statusCode, 401);

    // 2. 非回环且不受信任的 Host 返回 403
    const okConn = { requestRejection: () => undefined, isTrusted: () => false };
    const handler = createDshApiHandler(dir, () => okConn);
    const r403 = mockReqRes({ url: `${API_PREFIX}/state`, host: "evil.example:80" });
    await handler(r403.req, r403.res);
    assert.equal(r403.read().statusCode, 403);

    // 3. requestRejection 拒绝返回 401
    const rejHandler = createDshApiHandler(dir, () => ({ requestRejection: () => 401 }));
    const r401 = mockReqRes({ url: `${API_PREFIX}/state` });
    await rejHandler(r401.req, r401.res);
    assert.equal(r401.read().statusCode, 401);

    // 4. 正常 GET /state
    const rState = mockReqRes({ url: `${API_PREFIX}/state` });
    await handler(rState.req, rState.res);
    assert.equal(rState.read().statusCode, 200);
    const st = rState.read().json.state;
    assert.equal(st.providers.length, 20);
    assert.ok(st.configRevision);

    // 5. POST /config 拒绝过期版本与特权字段
    const rStale = mockReqRes({
      method: "POST",
      url: `${API_PREFIX}/config`,
      body: JSON.stringify({ config: st.diskConfig, expectedRevision: "stale-rev" }),
    });
    await handler(rStale.req, rStale.res);
    assert.equal(rStale.read().statusCode, 400);

    // 6. POST /preset 切换套餐
    const rPreset = mockReqRes({
      method: "POST",
      url: `${API_PREFIX}/preset`,
      body: JSON.stringify({ presetId: "cn-cloud", expectedRevision: st.configRevision }),
    });
    await handler(rPreset.req, rPreset.res);
    assert.equal(rPreset.read().statusCode, 200);
    assert.ok(rPreset.read().json.state.config.members.some((m: { providerId: string }) => m.providerId === "qwen"));

    // 7. 历史详情脱敏 + 清空需 confirm: true
    appendRun(
      dir,
      {
        id: "dsh-run-1",
        ts: new Date().toISOString(),
        kind: "advisor",
        roleLabel: "军师",
        provider: "qwen",
        model: "qwen-plus",
        status: "ok",
        exitCode: 0,
        durationMs: 25,
        summary: "token=sk-proj-dshsecret12345",
      },
      "Bearer secret_token_xyz",
      false,
    );
    const rDetail = mockReqRes({ url: `${API_PREFIX}/run?id=dsh-run-1` });
    await handler(rDetail.req, rDetail.res);
    assert.equal(rDetail.read().statusCode, 200);
    assert.ok(!rDetail.read().json.detail.fullOutput.includes("secret_token_xyz"));

    const rClearBad = mockReqRes({ method: "POST", url: `${API_PREFIX}/clear-history`, body: "{}" });
    await handler(rClearBad.req, rClearBad.res);
    assert.equal(rClearBad.read().statusCode, 400);

    const rClearOk = mockReqRes({
      method: "POST",
      url: `${API_PREFIX}/clear-history`,
      body: JSON.stringify({ confirm: true }),
    });
    await handler(rClearOk.req, rClearOk.res);
    assert.equal(rClearOk.read().statusCode, 200);
    assert.equal(getDshDashboardState(dir).recentRuns.length, 0);

    // 8. v3.1.1 新增路由：密钥仓写入/删除、中转站防碰撞、CLI 登录边界校验
    const prevBackend = process.env.M3T_VAULT_BACKEND;
    process.env.M3T_VAULT_BACKEND = "file";
    try {
      const rSecSave = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/secret`,
        body: JSON.stringify({ envName: "ZHIPU_CODING_API_KEY", value: "dsh-vault-secret-999" }),
      });
      await handler(rSecSave.req, rSecSave.res);
      assert.equal(rSecSave.read().statusCode, 200);
      assert.equal(rSecSave.read().json.source, "vault");
      assert.ok(!JSON.stringify(rSecSave.read().json).includes("dsh-vault-secret-999"));

      const rSecDel = mockReqRes({
        method: "DELETE",
        url: `${API_PREFIX}/secret`,
        body: JSON.stringify({ envName: "ZHIPU_CODING_API_KEY" }),
      });
      await handler(rSecDel.req, rSecDel.res);
      assert.equal(rSecDel.read().statusCode, 200);
      assert.equal(rSecDel.read().json.source, "none");

      const rRelayBadEnv = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/provider`,
        body: JSON.stringify({
          id: "dsh-bad-relay", label: "Bad Relay", category: "subscription", adapter: "openai-chat",
          baseUrl: "https://relay.example/v1", credentialEnv: "CODEX_API_KEY", defaultModel: "demo", createOnly: true,
        }),
      });
      await handler(rRelayBadEnv.req, rRelayBadEnv.res);
      assert.equal(rRelayBadEnv.read().statusCode, 400);

      const rRelayOk = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/provider`,
        body: JSON.stringify({
          id: "dsh-sub-relay", label: "DSH Sub", category: "subscription", adapter: "openai-chat",
          baseUrl: "https://relay.example/v1", credentialEnv: "M3T_RELAY_DSH_SUB_API_KEY",
          defaultModel: "demo", createOnly: true, secretValue: "dsh-relay-secret-777",
        }),
      });
      await handler(rRelayOk.req, rRelayOk.res);
      assert.equal(rRelayOk.read().statusCode, 200);
      assert.ok(!JSON.stringify(rRelayOk.read().json).includes("dsh-relay-secret-777"));

      const rRelayDup = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/provider`,
        body: JSON.stringify({
          id: "dsh-sub-relay", label: "DSH Sub 2", category: "subscription", adapter: "openai-chat",
          baseUrl: "https://other.example/v1", credentialEnv: "M3T_RELAY_DSH_SUB_2_API_KEY",
          defaultModel: "demo", createOnly: true, secretValue: "dsh-relay-secret-888",
        }),
      });
      await handler(rRelayDup.req, rRelayDup.res);
      assert.equal(rRelayDup.read().statusCode, 400);

      const rRelayDel = mockReqRes({
        method: "DELETE",
        url: `${API_PREFIX}/provider`,
        body: JSON.stringify({ id: "dsh-sub-relay" }),
      });
      await handler(rRelayDel.req, rRelayDel.res);
      assert.equal(rRelayDel.read().statusCode, 200);

      const rLoginBad = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/cli-login`,
        body: JSON.stringify({ providerId: "codex-cli", extra: "nope" }),
      });
      await handler(rLoginBad.req, rLoginBad.res);
      assert.equal(rLoginBad.read().statusCode, 400);

      const rLoginBig = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/cli-login`,
        body: JSON.stringify({ providerId: "codex-cli" }).padEnd(4097),
      });
      await handler(rLoginBig.req, rLoginBig.res);
      assert.equal(rLoginBig.read().statusCode, 413);

      const rLoginStatus = mockReqRes({
        method: "POST",
        url: `${API_PREFIX}/cli-login-status`,
        body: "{}",
      });
      await handler(rLoginStatus.req, rLoginStatus.res);
      assert.equal(rLoginStatus.read().statusCode, 200);
      assert.equal(rLoginStatus.read().json.login.status, "idle");
    } finally {
      if (prevBackend === undefined) delete process.env.M3T_VAULT_BACKEND;
      else process.env.M3T_VAULT_BACKEND = prevBackend;
    }

    // 9. 客户端 JS 语法合法
    const chk = runNode(["--check", "dsh/lib/client.js"]);
    assert.equal(chk.status, 0, chk.stderr);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("DSH apply(ctx) never reads ctx.connection without inject (Cordis v4 strict guard)", () => {
  const prevDir = process.env.M3T_DSH_DATA_DIR;
  const dir = mkdtempSync(join(tmpdir(), "m3t-dsh-cordis-"));
  process.env.M3T_DSH_DATA_DIR = dir;
  try {
    const routes: Array<{ path: string; auth?: string }> = [];
    const strictCtx = {
      get connection(): undefined {
        throw new Error('cannot get property "connection" without inject');
      },
      get(key: string) {
        if (key === "connection") throw new Error('cannot get property "connection" without inject');
        return undefined;
      },
      inject(deps: string[], cb: (subCtx: Record<string, unknown>) => void) {
        if (deps.includes("connection")) cb({ connection: { requestRejection: () => undefined } });
        if (deps.includes("webServer")) {
          cb({
            effect: (fn: () => void) => fn(),
            webServer: {
              register: (r: { path: string; auth?: string }) => {
                routes.push(r);
                return () => {};
              },
            },
          });
        }
        if (deps.includes("tools")) cb({ effect: (fn: () => void) => fn(), tools: { register: () => () => {} } });
        if (deps.includes("systemPrompt")) cb({ effect: (fn: () => void) => fn(), systemPrompt: { context: () => () => {} } });
      },
    };
    applyDshPlugin(strictCtx);
    assert.equal(routes.length, 12);
    assert.ok(routes.every(r => r.auth === "required"));
  } finally {
    if (prevDir === undefined) delete process.env.M3T_DSH_DATA_DIR;
    else process.env.M3T_DSH_DATA_DIR = prevDir;
    rmSync(dir, { recursive: true, force: true });
  }
});
