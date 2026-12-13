import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { CallToolResultSchema } from "@modelcontextprotocol/sdk/types.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { APP_ONLY_META, cliDataDir, createServer, DASHBOARD_META, DASHBOARD_RESOURCE } from "../src/core/server.js";
import type { DashboardState } from "../src/shared/types.js";
import { execFileSync } from "node:child_process";
import { fixture, supportRestrictedPipes } from "./helpers.js";

async function connect(t: TestContext) {
  const dir = fixture(t);
  const server = createServer(dir);
  const client = new Client({ name: "test", version: "1" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  await client.connect(b);
  t.after(async () => { await client.close(); await server.close(); });
  return { dir, client };
}

test("both CLI data directory syntaxes are supported", () => {
  assert.equal(cliDataDir(["--data-dir", "./my dir"]), "./my dir");
  assert.equal(cliDataDir(["--data-dir=./my dir"]), "./my dir");
  assert.equal(cliDataDir([]), undefined);
  assert.throws(() => cliDataDir(["--data-dir"]));
});

test("tools/list carries UI entrypoints and eight model tools and nine app-only tools", async t => {
  const { client } = await connect(t);
  const { tools } = await client.listTools();
  const byName = new Map(tools.map(tool => [tool.name, tool]));
  assert.equal(byName.size, 17);
  assert.deepEqual(DASHBOARD_META, {
    ui: { resourceUri: "ui://multi-model-team/dashboard.html" },
    "com.google.antigravity/ui": { entrypoints: [
      { type: "aux_pane", title: "多模型协同" }, { type: "global", title: "多模型协同" },
    ] },
  });
  assert.deepEqual(byName.get("open_dashboard")?._meta, DASHBOARD_META);
  assert.deepEqual(byName.get("open_dashboard")?.inputSchema.required ?? [], []);
  assert.deepEqual(APP_ONLY_META, { ui: { visibility: ["app"] } });
  for (const name of ["app_get_state", "app_save_config", "app_apply_preset", "app_probe_member", "app_run_health_check",
    "app_get_run_detail", "app_clear_history", "app_discover_subscriptions", "app_open_vault_panel"]) {
    assert.deepEqual(byName.get(name)?._meta, APP_ONLY_META);
  }
  for (const [name, required] of Object.entries({
    ask_advisor: ["task"], delegate_work: ["workdir", "task"], review_changes: ["repoDir"],
    ask_deepseek: ["task"], run_gpt_worker: ["workdir", "task"], run_gpt_review: ["repoDir"], get_team_status: [],
  })) {
    assert.ok(byName.has(name));
    assert.equal(byName.get(name)?._meta, undefined);
    assert.deepEqual(byName.get(name)?.inputSchema.required ?? [], required);
  }
});

test("resources/list and resources/read include MIME, URI and border metadata", async t => {
  const { client, dir } = await connect(t);
  assert.deepEqual(DASHBOARD_RESOURCE, {
    uri: "ui://multi-model-team/dashboard.html", mimeType: "text/html;profile=mcp-app", _meta: { ui: { prefersBorder: false } },
  });
  const { resources } = await client.listResources();
  assert.deepEqual(resources, [{ name: "dashboard", ...DASHBOARD_RESOURCE }]);
  const { uri } = DASHBOARD_RESOURCE;
  const fallback = await client.readResource({ uri });
  assert.ok("text" in fallback.contents[0]);
  assert.match(fallback.contents[0].text, /html/i);
  process.env.M3T_APP_HTML = join(dir, "custom.html");
  writeFileSync(process.env.M3T_APP_HTML, "<p>test</p>");
  assert.deepEqual((await client.readResource({ uri })).contents, [{ ...DASHBOARD_RESOURCE, text: "<p>test</p>" }]);
});

test("empty dashboard call, config save, cached health, history details and clear are interoperable", async t => {
  const { client, dir } = await connect(t);
  const call = async (name: string, args = {}) => CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  const dashboard = await call("open_dashboard");
  assert.equal(dashboard.isError, undefined);
  assert.deepEqual(dashboard.structuredContent?.recentRuns, []);
  assert.ok(dashboard.structuredContent?.config);
  assert.equal((dashboard.structuredContent?.env as { dataDir: string }).dataDir, dir);
  const config = (dashboard.structuredContent as unknown as DashboardState).diskConfig;
  for (const m of config.members) m.enabled = false;
  const saved = await call("app_save_config", { config, expectedRevision: dashboard.structuredContent?.configRevision });
  assert.equal(saved.isError, undefined);
  assert.deepEqual(saved.structuredContent?.config, config);
  const health = await call("app_run_health_check");
  assert.equal(health.structuredContent?.overallOk, false);
  assert.deepEqual((await call("app_get_state")).structuredContent?.lastHealthCheck, health.structuredContent);
  const run = await call("run_gpt_worker", { workdir: dir, task: "disabled" });
  assert.equal(run.isError, true);
  const id = (run.structuredContent?.record as { id: string }).id;
  const detail = await call("app_get_run_detail", { id });
  assert.equal(detail.structuredContent?.fullOutput, run.structuredContent?.output);
  assert.equal((await call("app_clear_history")).isError, true);
  assert.deepEqual((await call("app_clear_history", { confirm: true })).structuredContent, { ok: true });
  assert.equal((await call("app_get_run_detail", { id })).isError, true);
});


test("MCP validates privileged edits and stale presets, probes one member and runs the generic tools and aliases", async t => {
  const { client, dir } = await connect(t);
  const call = async (name: string, args = {}) => CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  const states = await call("app_get_state");
  const state = states.structuredContent as unknown as DashboardState;
  assert.equal(state.providers.length, 20);
  assert.equal(state.presets.length, 6);
  const expectedRevision = state.configRevision;
  const file = join(dir, "providers.local.json");
  writeFileSync(file, "[]");
  for (const config of [{ providers: [] }, { codexPath: "evil" }, { roles: { worker: { candidates: ["bad"] } } },
    { members: [{ ...state.config.members[0], providerId: "fake" }, ...state.config.members.slice(1)] },
    { members: [{ ...state.config.members[0], baseUrl: "https://invalid.example" }, ...state.config.members.slice(1)] }]) {
    assert.equal((await call("app_save_config", { config, expectedRevision })).isError, true);
  }
  assert.equal(readFileSync(file, "utf8"), "[]");
  const changed = await call("app_apply_preset", { presetId: "local-free", expectedRevision });
  assert.equal(changed.isError, undefined);
  const local = changed.structuredContent as unknown as DashboardState;
  assert.equal(local.config.members[0].providerId, "ollama");
  assert.notEqual(local.configRevision, expectedRevision);
  assert.equal((await call("app_apply_preset", { presetId: "cn-cloud", expectedRevision })).isError, true);
  assert.deepEqual((await call("get_team_status")).structuredContent?.config, local.config);
  const urls: string[] = [];
  t.mock.method(globalThis, "fetch", async (url: string) => {
    urls.push(url);
    return Response.json({ choices: [{ message: { content: "OK" } }] });
  });
  const memberId = local.config.members[0].id;
  assert.equal((await call("app_probe_member", { memberId: "absent" })).isError, true);
  const health = await call("app_probe_member", { memberId });
  assert.equal(health.structuredContent?.memberId, memberId);
  assert.equal(health.structuredContent?.ok, true);
  assert.equal(urls.length, 1);
  assert.equal((await call("app_run_health_check")).structuredContent?.overallOk, true);
  assert.equal(urls.length, 3);
  assert.deepEqual((await call("app_get_state")).structuredContent?.recentRuns, []);
  for (const name of ["ask_advisor", "ask_deepseek", "delegate_work", "run_gpt_worker"]) {
    const run = await call(name, { task: "test", workdir: dir, memberId });
    assert.equal(run.isError, undefined);
    assert.equal((run.structuredContent?.record as { memberId: string }).memberId, memberId);
  }
  assert.equal(urls.length, 7);
});

test("MCP reviews real staged, unstaged, branch and commit diffs, redacting before bounded upload and parsing only the last line", async t => {
  const path = process.env.PATH;
  const { client, dir } = await connect(t);
  process.env.PATH = path;
  supportRestrictedPipes(t, dir);
  const repoDir = join(dir, "repo");
  mkdirSync(repoDir);
  const git = (...args: string[]) => execFileSync("git", args, {
    cwd: repoDir, stdio: "ignore", windowsHide: true,
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: join(dir, "no-git-config") },
  });
  const commit = (message: string) => git("-c", "user.name=Test", "-c", "user.email=test@example.org", "commit", "-m", message);
  git("init", "-b", "main");
  writeFileSync(join(repoDir, "file.txt"), "initial\n");
  git("add", "file.txt");
  commit("initial");
  git("branch", "base");
  writeFileSync(join(repoDir, "file.txt"), "branch-change\n");
  git("add", "file.txt");
  commit("branch-commit");
  const ref = readFileSync(join(repoDir, ".git", "refs", "heads", "main"), "utf8").trim();
  writeFileSync(join(repoDir, "file.txt"), "staged\n");
  git("add", "file.txt");
  process.env.GEMINI_API_KEY = "long_fake_key_for_review";
  const changed = "staged\nunstaged\npassword=private_value\nlong_fake_key_for_review\n";
  writeFileSync(join(repoDir, "file.txt"), changed);
  writeFileSync(join(repoDir, "untracked.txt"), "do-not-upload-contents");
  const call = async (name: string, args = {}) => CallToolResultSchema.parse(await client.callTool({ name, arguments: args }));
  await call("app_apply_preset", { presetId: "local-free" });
  await call("app_save_config", { config: { security: { redactSecrets: false } } });
  const sent: { messages: { content: string }[] }[] = [];
  let verdict = "Example VERDICT: PASS\nVERDICT: BLOCK";
  t.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    sent.push(JSON.parse(String(init.body)));
    return Response.json({ choices: [{ message: { content: verdict } }] });
  });
  const review = await call("review_changes", { repoDir, context: "token=private_context" });
  const record = review.structuredContent?.record as DashboardState["recentRuns"][number];
  assert.equal(record.status, "blocked", JSON.stringify(review.content));
  assert.equal(record.verdict, "BLOCK");
  assert.equal(record.roleId, "reviewer");
  assert.equal(record.capabilityMode, "read-only");
  assert.equal(sent.length, 1);
  const first = sent[0].messages[1].content;
  assert.match(first, /\+staged/);
  assert.match(first, /\+unstaged/);
  assert.match(first, /untracked.txt/);
  assert.match(first, /\[REDACTED\]/);
  assert.doesNotMatch(JSON.stringify(sent), /private_value|private_context|long_fake_key|do-not-upload/);
  assert.equal(readFileSync(join(repoDir, "file.txt"), "utf8"), changed);
  verdict = "OK\nVERDICT: PASS";
  const base = await call("run_gpt_review", { repoDir, base: "base" });
  assert.equal((base.structuredContent?.record as typeof record).verdict, "PASS");
  assert.match(sent[1].messages[1].content, /\+branch-change/);
  assert.doesNotMatch(sent[1].messages[1].content, /\+unstaged/);
  await call("review_changes", { repoDir, commit: ref });
  assert.match(sent[2].messages[1].content, /branch-commit/);
  for (const bad of [{ base: "--output=oops" }, { commit: "HEAD" }, { base: "base", commit: ref }, { round: 3 }]) {
    assert.equal((await call("review_changes", { repoDir, ...bad })).isError, true);
  }
  assert.equal(sent.length, 3);
  writeFileSync(join(repoDir, "file.txt"), changed + "测".repeat(60000) + "\ntail-not-sent\n");
  verdict = "VERDICT: PASS\nincomplete";
  const invalid = await call("review_changes", { repoDir, memberId: "ollama" });
  assert.equal(invalid.isError, true);
  assert.match(String(invalid.structuredContent?.output), /已截断/);
  assert.equal(sent.length, 4);
  const last = sent[3].messages[1].content;
  assert.ok(Buffer.byteLength(last) <= 120 * 1024);
  assert.match(last, /已截断/);
  assert.doesNotMatch(last, /private_value|long_fake_key|tail-not-sent|\uFFFD/);
});
