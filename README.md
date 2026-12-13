# 多模型协同团队（Multi-Model Team v3.1）

[English Documentation](./README.en.md)

一个**高自由度、开箱即用、跨平台（Windows / macOS / Linux）**的多 AI 协同插件，同一套核心引擎原生支持 **Antigravity**、**Codex（CLI & 桌面版）** 和 **DeepSeek Harness (DSH)** 三大宿主。你可以自由组合手里的任意 AI 订阅或 API（**ChatGPT/Codex CLI、Claude Code、Gemini CLI、智谱 GLM / 阿里云百炼 / 火山方舟 / Kimi Coding Plan、DeepSeek、通义千问、豆包、OpenAI、Anthropic、OpenRouter、本地 Ollama / LM Studio 或零费用剪贴板**），按 **架构军师 / 执行工程师 / 代码审查员** 三个岗位自由分工与自动兜底。

---

## 核心特性

- **v3.1 一键订阅接入（免配环境变量、免重启生效）**：
  - **自动扫描本机订阅**：面板自动检测已登录的 **Codex CLI（ChatGPT 订阅）**、**Claude Code（Claude 订阅）**、**Gemini CLI（Google 订阅）** 以及本机 **Ollama / LM Studio**，一键加入成员池；
  - **4 大官方 Coding Plan 内置预设**：内置 **智谱 GLM Coding Plan**、**阿里云百炼 Coding Plan**、**火山方舟 Coding Plan**、**Kimi Code 会员订阅** 官方专属端点，并与按量 API 隔离防误扣；
  - **跨平台本机安全密钥仓 + 终端向导**：支持通过本机回环安全面板或 `node scripts/add-subscription.mjs` 交互向导将订阅密钥加密存入本机密钥仓（Windows 原生 **DPAPI** / POSIX `0600` **AES-256-GCM**），**无需配置系统环境变量、无需重启宿主即刻生效**，同时严格保证密钥绝不写入 `config.json`、绝不暴露给大模型。
- **20 个内置主流 AI 预设，自由捏团队**：按「会员订阅 & Coding Plan / 按量云端 API / 本地免费与自定义中转」清晰分类，内置 **6 套一键团队套餐**（含「CLI 订阅全明星」与「国产编程套餐」）。
- **纯 API / 订阅模型也能做代码审查**：就算没有装 Codex CLI，也可以把 Claude / Gemini / DeepSeek / 通义千问 / Kimi / Coding Plan / Ollama 指派为审查员，插件自动只读提取脱敏后的 `git diff` 送审并按两级标准（`PASS` / `BLOCK`）把关。
- **三大宿主原生适配**：Antigravity 原生侧栏 MCP App 面板、Codex 独立本机 `127.0.0.1` 回环安全 Web 面板、DSH 原生设置页与工具注册。
- **零依赖单文件分发**：`dist/server.mjs`、`dist/dashboard.html`、`dist/dashboard-server.mjs`、`dist/add-subscription.mjs` 与 `dsh/lib/index.js` 均为自包含单文件，仅需 Node.js 20+。
- **企业级安全红线**：
  - 密钥绝不落盘进 `config.json`、绝不通过 MCP 工具向大模型开放写入或读取；
  - 端点 URL、可执行路径与凭据变量名受本机鉴权边界保护，请求前二次校验防 SSRF，子进程环境变量白名单隔离；
  - 历史记录、Diff、错误与运行输出自动线性脱敏（覆盖环境变量、密钥仓运行态原值/URL 编码/JSON 转义、`sk-`、`Bearer/Basic`、AWS、URL 密码等）；
  - 跨进程文件互斥锁 + 乐观版本锁，防止多窗口并发覆盖配置或丢失历史。

---

## 3 分钟快速安装

前提条件：已安装 **Node.js 20+**。本仓库同一套核心引擎原生支持 **Antigravity**、**DeepSeek Harness (DSH)** 和 **Codex（CLI & 桌面版）** 三大宿主：

### 1) 安装到 Antigravity

```bash
git clone https://github.com/imbadboygg/multi-model-team.git multi-model-team
cd multi-model-team
node scripts/install.mjs
```

### 2) 安装到 DeepSeek Harness (DSH)

- **DSH 桌面端**：在 DeepSeek Harness 界面打开 **设置 → 插件（Plugins）→ 本地安装**，选择仓库内的 `dsh` 目录（例如 `<仓库路径>/dsh`）。
- **自定义 CLI Profile**：

```bash
dsh plugin --profile <profile名> add "link:<仓库绝对路径>/dsh"
```

重启 DeepSeek Harness 后，打开 **设置 → 多模型协同** 即可自由配置 AI 成员池、岗位兜底链和一键连通自检（配置独立存于 `~/.dsh/multi-model-team/`，默认以 DSH 为总管）。

### 3) 安装到 Codex（CLI & 桌面版）

```bash
# 安装 MCP 服务 + Codex 专版协同技能（自动备份 ~/.codex/config.toml，默认不修改 AGENTS.md）
node scripts/install-codex.mjs install

# 如希望顺便在 ~/.codex/AGENTS.md 追加隔离标记块规范，可加上 --with-rules
node scripts/install-codex.mjs install --with-rules

# 一键自检 / 安全卸载
node scripts/install-codex.mjs doctor
node scripts/install-codex.mjs uninstall
```

安装完成后重启 Codex（CLI 或桌面版），在对话中直接说「**打开多模型协同面板**」（自动在本机 `127.0.0.1` 回环打开浏览器可视化面板，采用一次性 Token + 源绑定 Proof 鉴权，空闲 30 分钟自动退出）或「**请军师背靠背评估这个方案**」即可开始协同。Codex 与 Antigravity 默认共享同一份本机 AI 阵容配置与协同历史。

### 4) 30 秒接入你的 AI 订阅（免配环境变量、免重启）

```bash
# 交互式一键向导：自动扫描本机 Codex / Claude / Gemini CLI 与 Ollama，
# 并支持加密录入 Coding Plan（智谱 / 百炼 / 火山方舟 / Kimi）或自定义订阅中转
node scripts/add-subscription.mjs

# 也可以直接打开本机浏览器安全面板录入密钥与中转站
node scripts/add-subscription.mjs --open-panel
```

安装完成后刷新或重启宿主，打开面板即可：
1. 在 **「总览与套餐」** 顶部一键扫描并导入本机已就绪的 CLI 订阅 / 本地模型，或直接套用 6 套一键套餐；
2. 在 **「AI 成员池」** 的「会员订阅 & Coding Plan」分区点选套餐，填入密钥存入本机加密密钥仓（免重启立即生效）；
3. 点击 **「一键连通自检」**，绿灯即刻开干！

---

## 本地开发与构建

```bash
npm install
npm run typecheck
npm test
npm run build
node scripts/install.mjs
```

## 开源协议

[MIT License](./LICENSE)
