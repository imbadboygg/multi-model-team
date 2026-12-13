# Multi-Model Team v3.1 (Antigravity / Codex / DSH Plugin)

[简体中文文档](./README.md)

A **highly flexible, zero-dependency, cross-platform (Windows / macOS / Linux)** multi-AI orchestration plugin powered by one shared core engine across **Antigravity**, **Codex (CLI & Desktop)**, and **DeepSeek Harness (DSH)**. Mix and match any AI subscriptions or APIs (**ChatGPT/Codex CLI, Claude Code, Gemini CLI, Zhipu GLM / Alibaba Bailian / Volcengine Ark / Kimi Coding Plans, DeepSeek, Qwen, Doubao, OpenAI, Anthropic, OpenRouter, local Ollama / LM Studio, or zero-cost clipboard handoff**) across three decoupled roles: **Advisor**, **Worker**, and **Reviewer**.

---

## Key Features

- **v3.1 One-Click Subscription Onboarding (No Env Vars, No Restart Needed)**:
  - **Auto-Discover Local Subscriptions**: Automatically detects signed-in **Codex CLI (ChatGPT)**, **Claude Code (Claude)**, **Gemini CLI (Google)**, and local **Ollama / LM Studio** services for one-click import;
  - **4 Official Coding Plan Presets**: Built-in dedicated endpoints for **Zhipu GLM Coding Plan**, **Alibaba Bailian Coding Plan**, **Volcengine Ark Coding Plan**, and **Kimi Code**, isolated from pay-as-you-go API endpoints;
  - **Cross-Platform Encrypted Vault + CLI Wizard**: Store subscription API keys via the loopback web vault or `node scripts/add-subscription.mjs` (Windows native **DPAPI** / POSIX `0600` **AES-256-GCM**) with immediate effect—zero env var setup, zero restart, never written to `config.json`, and never exposed to LLMs.
- **20 Built-In Provider Presets + 6 One-Click Team Presets**: Organized by **Subscriptions & Coding Plans / Pay-As-You-Go Cloud APIs / Local & Custom Relays**, including **CLI Subscription All-Stars** and **China Coding Plan Pack**.
- **API & Subscription Code Review**: Even without Codex CLI, assign Claude, Gemini, DeepSeek, Qwen, Kimi, Coding Plan, or Ollama as your `reviewer`—safely extracts a size-capped, secret-redacted `git diff` and enforces two-tier `VERDICT: PASS | BLOCK` gating (capped at 2 rounds).
- **Native Across All 3 Hosts**: Antigravity native sidebar MCP App panel, Codex loopback `127.0.0.1` authenticated web dashboard, and DSH native settings UI & Agent tools.
- **Zero-Dependency Distribution**: Pre-bundled `dist/server.mjs`, `dist/dashboard.html`, `dist/dashboard-server.mjs`, `dist/add-subscription.mjs`, and `dsh/lib/index.js` require only Node.js 20+.
- **Defense-in-Depth Security**:
  - Secrets never touch `config.json` and cannot be read or written by LLMs through MCP tools;
  - Endpoints, binary paths, and credential bindings are protected by local auth boundaries, pre-request SSRF rechecks, and allowlisted child-process environments;
  - Automatic secret redaction across logs, diffs, structured errors, history, and outputs (including raw, URL-encoded, and JSON-escaped vault/env values), plus cross-process file locks and optimistic concurrency revisions.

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

### 4) Connect Your AI Subscriptions in 30 Seconds (No Env Vars / No Restart)

```bash
# Interactive wizard: auto-discovers local Codex / Claude / Gemini CLI & Ollama,
# and encrypts Coding Plan (GLM / Bailian / Ark / Kimi) or custom relay keys into the local vault
node scripts/add-subscription.mjs

# Or open the authenticated local browser vault panel directly
node scripts/add-subscription.mjs --open-panel
```

Reload your host and open the **Multi-Model Team** panel:
1. Scan & import ready CLI subscriptions / local models from **Overview & Presets**, or apply one of the 6 team presets;
2. Enter Coding Plan or custom relay keys into the encrypted local vault under **AI Member Pool** (active immediately without restart);
3. Run **Health Check** and start collaborating!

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
