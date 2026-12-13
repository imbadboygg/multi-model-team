import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
import { request as httpRequest } from "node:http";
import { join } from "node:path";
import { describe, it } from "node:test";
import { startDashboardServer } from "../src/codex/dashboard-server.js";
import { fixture } from "./helpers.js";

function rawRequest(
  port: number,
  opts: { method?: string; path: string; headers?: Record<string, string>; body?: string },
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const req = httpRequest(
      {
        hostname: "127.0.0.1",
        port,
        method: opts.method ?? "GET",
        path: opts.path,
        headers: opts.headers,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8"),
          });
        });
      },
    );
    req.on("error", reject);
    if (opts.body) req.write(opts.body);
    req.end();
  });
}

describe("Codex 回环安全 Web 控制面板", () => {
  it("B5/B6/B8 全面验证：Host 校验、源绑定 Proof、已登录态防令牌重放、CSP Nonce、异常不崩进程", async (t) => {
    const dataDir = fixture(t);
    const started = await startDashboardServer({ dataDir, idleTimeoutMs: 0, writeRuntimeFile: true });
    try {
      const origin = `http://127.0.0.1:${started.port}`;

      // 1. 恶意 Host 头（DNS Rebinding）必须返回 403
      const badHost = await rawRequest(started.port, {
        path: "/healthz",
        headers: { Host: "evil.example.com" },
      });
      assert.equal(badHost.status, 403);

      // 2. GET / 下发严格 CSP nonce、X-Frame-Options: DENY 与 HTTP 模式引导标记
      const page = await rawRequest(started.port, { path: "/" });
      assert.equal(page.status, 200);
      assert.equal(page.headers["x-frame-options"], "DENY");
      assert.equal(page.headers["access-control-allow-origin"], undefined);
      assert.match(String(page.headers["content-security-policy"]), /script-src 'nonce-[^']+'/);
      assert.match(page.body, /window\.__M3T_HTTP_MODE__=true/);

      // 3. 未认证调用 /api/tool 必须 401
      const unauth = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: { Origin: origin, "X-M3T-Request": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ name: "app_get_state", arguments: {} }),
      });
      assert.equal(unauth.status, 401);

      // 4. 正确一次性引导 Token 换取 HttpOnly+SameSite=Strict Cookie + 源绑定 session proof
      const authOk = await rawRequest(started.port, {
        method: "POST",
        path: "/api/auth",
        headers: { Origin: origin, "X-M3T-Request": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ token: started.bootstrapToken }),
      });
      assert.equal(authOk.status, 200);
      const setCookie = String(authOk.headers["set-cookie"] ?? "");
      assert.match(setCookie, /m3t_dash_sid=/);
      assert.match(setCookie, /HttpOnly/i);
      assert.match(setCookie, /SameSite=Strict/i);
      const cookiePair = setCookie.split(";")[0];
      const proof = JSON.parse(authOk.body).proof as string;
      assert.ok(typeof proof === "string" && proof.length >= 32);

      // 5. B5 回归：仅携带 Cookie（模拟本机其他端口窃取 Cookie）缺少 X-M3T-Proof 必须被拒（401）
      const cookieOnly = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: { Origin: origin, "X-M3T-Request": "1", "Content-Type": "application/json", Cookie: cookiePair },
        body: JSON.stringify({ name: "app_get_state", arguments: {} }),
      });
      assert.equal(cookieOnly.status, 401);

      // 6. B6 回归：已登录会话提交新引导令牌后，该新令牌必须立刻失效、无 Cookie 重放必须返回 401
      const secondToken = started.issueBootstrapToken();
      const reAuth = await rawRequest(started.port, {
        method: "POST",
        path: "/api/auth",
        headers: {
          Origin: origin,
          "X-M3T-Request": "1",
          "X-M3T-Proof": proof,
          "Content-Type": "application/json",
          Cookie: cookiePair,
        },
        body: JSON.stringify({ token: secondToken }),
      });
      assert.equal(reAuth.status, 200);
      const newCookie = String(reAuth.headers["set-cookie"] ?? "").split(";")[0];
      const newProof = JSON.parse(reAuth.body).proof as string;
      assert.notEqual(newProof, proof);

      const replaySecond = await rawRequest(started.port, {
        method: "POST",
        path: "/api/auth",
        headers: { Origin: origin, "X-M3T-Request": "1", "Content-Type": "application/json" },
        body: JSON.stringify({ token: secondToken }),
      });
      assert.equal(replaySecond.status, 401);

      // 7. 携带有效 Cookie + X-M3T-Proof 调用白名单工具 app_get_state 成功
      const stateRes = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: {
          Origin: origin,
          "X-M3T-Request": "1",
          "X-M3T-Proof": newProof,
          "Content-Type": "application/json",
          Cookie: newCookie,
        },
        body: JSON.stringify({ name: "app_get_state", arguments: {} }),
      });
      assert.equal(stateRes.status, 200);
      assert.ok(JSON.parse(stateRes.body).structuredContent?.config?.members?.length >= 1);

      // 8. 非白名单工具必须 403；app_clear_history 无 confirm 返回错误
      const forbiddenTool = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: {
          Origin: origin,
          "X-M3T-Request": "1",
          "X-M3T-Proof": newProof,
          "Content-Type": "application/json",
          Cookie: newCookie,
        },
        body: JSON.stringify({ name: "delegate_work", arguments: { workdir: dataDir, task: "hi" } }),
      });
      assert.equal(forbiddenTool.status, 403);

      const noConfirm = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: {
          Origin: origin,
          "X-M3T-Request": "1",
          "X-M3T-Proof": newProof,
          "Content-Type": "application/json",
          Cookie: newCookie,
        },
        body: JSON.stringify({ name: "app_clear_history", arguments: {} }),
      });
      assert.equal(noConfirm.status, 200);
      assert.equal(JSON.parse(noConfirm.body).isError, true);

      // 9. B8 回归：保存损坏 JSON 时错误分支不引发 unhandledRejection，服务保持存活
      writeFileSync(join(dataDir, "config.json"), "{broken json", "utf8");
      const brokenSave = await rawRequest(started.port, {
        method: "POST",
        path: "/api/tool",
        headers: {
          Origin: origin,
          "X-M3T-Request": "1",
          "X-M3T-Proof": newProof,
          "Content-Type": "application/json",
          Cookie: newCookie,
        },
        body: JSON.stringify({ name: "app_save_config", arguments: { config: {} } }),
      });
      assert.equal(brokenSave.status, 200);
      assert.equal(JSON.parse(brokenSave.body).isError, true);
      const stillAlive = await rawRequest(started.port, { path: "/healthz" });
      assert.equal(stillAlive.status, 200);

      // 10. 无 adminToken 调用 /shutdown 必须 401
      const badStop = await rawRequest(started.port, { method: "POST", path: "/shutdown" });
      assert.equal(badStop.status, 401);
    } finally {
      await started.close();
    }
  });
});
