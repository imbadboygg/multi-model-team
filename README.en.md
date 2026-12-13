# Multi-Model Team v3.0 (Antigravity MCP App Plugin)

[简体中文文档](./README.md)

A **highly flexible, zero-dependency, cross-platform (Windows / macOS / Linux)** **Antigravity native MCP App plugin** that lets anyone mix and match **any AI providers** (**Codex CLI, Claude Code, DeepSeek, Qwen, Kimi, Zhipu GLM, Doubao, OpenAI, Anthropic, OpenRouter, Gemini API, local Ollama / LM Studio, or zero-cost clipboard handoff**) across three decoupled roles: **Advisor**, **Worker**, and **Reviewer**.

---

## Key Features

- **15 Built-In Provider Presets + Custom Member Pool**: Add, edit, toggle, or remove AI members freely in the native dashboard and wire ordered fallback chains for `advisor`, `worker`, and `reviewer`.
- **One-Click Team Presets**: Switch instantly between **Codex + DeepSeek**, **China Cloud Pack (DeepSeek + Qwen + Kimi)**, **Global Flagship (Codex/OpenAI + Claude + OpenRouter)**, or **Zero-Cost Local/Web (Ollama + Clipboard)**.
- **API-Backed Code Review**: Even without Codex CLI, assign Claude, DeepSeek, Qwen, Kimi, or Ollama as your `reviewer`—the plugin safely extracts a size-capped, secret-redacted `git diff` and enforces two-tier `VERDICT: PASS | BLOCK` gating (capped at 2 rounds).
- **Zero-Dependency Distribution**: Pre-bundled `dist/server.mjs` and `dist/dashboard.html` require only Node.js 20+—no `npm install` or `pip install` for end users.
- **Defense-in-Depth Security**:
  - API keys never touch `config.json`; credentials are read only from exact provider-bound environment variables or CLI logins.
  - Endpoints, binary paths, and custom gateways (`providers.local.json`) cannot be altered via MCP tools.
  - Automatic secret redaction across logs, diffs, history, and dashboard detail views, plus cross-process file locks and optimistic concurrency revisions.

---

## Quick Install

Prerequisites: **Node.js 20+**. The same core engine ships native support for **Antigravity**, **DeepSeek Harness (DSH)**, and **Codex (CLI & Desktop)**:

### 1) Install for Antigravity

```bash
git clone https://github.com/imbadboygg/multi-model-team.git multi-model-team
cd multi-model-team
node scripts/install.mjs
```

### 2) Install for DeepSeek Harness (DSH)

- **DSH Desktop App**: Open **Settings → Plugins → Install Local Plugin** and select the `dsh/` folder inside this repository.
- **Custom CLI Profiles**:

```bash
dsh plugin --profile <profile-name> add "link:<absolute-repo-path>/dsh"
```

Restart DeepSeek Harness and open **Settings → 多模型协同** to configure your AI member pool, role fallback chains, and health checks (stored independently in `~/.dsh/multi-model-team/`).

### 3) Install for Codex (CLI & Desktop)

```bash
# Install MCP server + Codex orchestrator skill (backs up ~/.codex/config.toml; leaves AGENTS.md untouched by default)
node scripts/install-codex.mjs install

# Optionally append an isolated rule block to ~/.codex/AGENTS.md
node scripts/install-codex.mjs install --with-rules

# Health check / safe uninstall
node scripts/install-codex.mjs doctor
node scripts/install-codex.mjs uninstall
```

Restart Codex (CLI or Desktop), then ask to **"Open the Multi-Model Team dashboard"** (launches a loopback-only `127.0.0.1` web dashboard with one-time token + origin-bound proof auth and 30-minute idle auto-exit) or **"Ask the advisor for an independent architecture review"**. Codex and Antigravity share the same local AI roster and collaboration history by default.

Reload Antigravity, open the **Multi-Model Team** panel from the sidebar or side-pane `+` menu, pick a preset or customize your AI members, and run **Health Check**.

---

## Development & Build

```bash
npm install
npm run typecheck
npm test
npm run build
node scripts/install.mjs
```

## License

[MIT License](./LICENSE)
