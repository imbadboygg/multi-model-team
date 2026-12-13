# dsh-multi-model-team（DeepSeek Harness 原生插件）

与 Antigravity 插件共享同一套 `multi-model-team v3.0` 通用多模型核心引擎，专为 **DeepSeek Harness (DSH)** 提供原生 Agent 工具与「设置 → 多模型协同」可视化配置页。

## 功能亮点

- **4 个原生 DSH Agent 工具**：`ask_advisor`（军师背靠背规划/逻辑挑刺/文案润色）、`delegate_work`（执行员沙箱写代码或纯 API 建议）、`review_changes`（分级代码审查 `PASS / BLOCK`，支持 Codex CLI 和纯 API 脱敏 Git Diff）、`get_team_status`（查看当前阵容）。
- **原生「设置 → 多模型协同」界面**：内置 15 个海内外厂商预设、一键团队套餐、自由增删 AI 成员池、岗位兜底链排序、单测与一键连通自检、脱敏协同历史查看。
- **独立配置目录**：默认存放在 `~/.dsh/multi-model-team/`，与 Antigravity 互不干扰；首次初始化自动按「DeepSeek 总管 + Gemini/千问军师 + GPT Codex 执行审查」配好默认阵容。

## 安装

在主仓库根目录执行 `npm run build:dsh` 生成 `dsh/lib/index.js` 后：

- **DSH 桌面端（desktop）**：在 DeepSeek Harness 界面打开 **设置 → 插件（Plugins）→ 本地安装 / 添加本地插件**，选择本目录（或已拷贝的 `~/.dsh/plugins/dsh-multi-model-team`）。
- **自定义 CLI Profile（如 headless / web）**：

```bash
dsh plugin --profile <你的profile名> add "link:<你的仓库路径>/dsh"
```

安装完成后重启 DeepSeek Harness，打开 **设置 → 多模型协同** 即可配置并运行一键自检。
