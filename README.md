# 多模型协同团队（Multi-Model Team v3.0）

[English Documentation](./README.en.md)

一个**高自由度、开箱即用、跨平台（Windows / macOS / Linux）**的 **Antigravity 原生 MCP App 插件**。你可以自由组合手里的任意 AI（**Codex、Claude、DeepSeek、通义千问 Qwen、Kimi、智谱 GLM、豆包、OpenAI、OpenRouter、本地 Ollama / LM Studio，或零费用剪贴板网页 AI**），按 **架构军师 / 执行工程师 / 代码审查员** 三个岗位自由分工与自动兜底。

---

## 核心特性

- **15 个内置主流 AI 预设，自由捏团队**：不绑定任何单一厂商！在面板「AI 成员池」里随时增删改 AI 成员，按岗位自由指派主力与候选兜底链。
- **一键团队套餐，新手 1 分钟上手**：内置 4 套开箱套餐（**Codex + DeepSeek 默认三杰** / **国产云全家桶** / **海外旗舰组合** / **本地 Ollama + 剪贴板零费用版**），一键切换。
- **纯 API 模型也能做代码审查**：就算没有装 Codex CLI，也可以把 Claude / DeepSeek / 通义千问 / Kimi / Ollama 指派为审查员，插件自动只读提取脱敏后的 `git diff` 送审并按两级标准（`PASS` / `BLOCK`）把关。
- **Antigravity 原生可视化面板**：在侧边栏 `+` 菜单或左侧导航栏直接打开「三模型协同 / 多模型协同」面板，自动跟随深/浅色主题，支持中英双语切换、单成员与全员一键连通自检、协同历史时间线。
- **零依赖单文件分发**：`dist/server.mjs` 和 `dist/dashboard.html` 均为自包含单文件，仅需 Node.js 20+，安装后**无需 `npm install` 或 `pip install`**。
- **企业级安全红线**：
  - API Key 绝不落盘进 `config.json`，仅从本机环境变量或既有 CLI 登录态读取；
  - 端点 URL、可执行路径与凭据变量名受代码目录或本机 `providers.local.json` 保护，绝不允许通过 MCP 工具篡改；
  - 历史记录与输出落盘及展示前自动线性脱敏（覆盖 `sk-`、`Bearer/Basic`、AWS、无用户名 URL 密码、嵌套转义引号及实时环境变量）；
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

安装完成后刷新或重启 Antigravity，在左侧栏或对话右侧 `+` 菜单打开面板：
1. 在 **「总览与套餐」** 选一套适合你手里 AI 的套餐，或在 **「AI 成员池」** 自由增删模型；
2. 打开 **「接入指南」** 查看按你当前阵容自动生成的环境变量设置命令；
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
