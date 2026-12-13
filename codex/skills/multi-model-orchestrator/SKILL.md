---
name: multi-model-orchestrator
description: 在 Codex 宿主中通过 multi-model-team MCP 工具编排多 AI 协同团队（DeepSeek、Gemini、Claude、通义千问、Kimi、智谱 GLM、豆包、Ollama 等 15 家厂商），实现背靠背独立规划、独立模块委派、两级代码审查门禁与本机浏览器可视化控制面板。当用户要求多模型协同、请军师评估、派其他模型执行/审查，或打开多模型协同面板时激活。
---

# 多模型协同编排技能（Codex 宿主专版）

本技能指导你（作为 **Codex 宿主项目总管**）通过 `multi-model-team` MCP 服务与其他 AI 成员协同工作（在 Codex 中工具名可能显示为原名或带 `multi-model-team` 前缀）。

## 1. 可用 MCP 工具（共 8 个对外协同工具）

| 工具 | 用途 | 关键注意事项 |
|---|---|---|
| `open_dashboard` | 在本机浏览器打开可视化控制面板（`127.0.0.1` 随机端口，支持切换 4 套套餐、管理 15 家厂商、岗位兜底链、一键连通自检、查看脱敏历史） | 仅在用户明确要求打开面板或切换团队配置时调用 |
| `get_team_status` | 查看当前团队成员配置、本机环境探测结果和各岗位主力/兜底链 | 只读、轻量 |
| `ask_advisor` | 请军师（`advisor`）背靠背独立出方案、挑逻辑刺（`role: "review-logic"`）或润色文案（`role: "copy"`） | **背靠背原则**：只给用户原话和必要背景，不要把你自己的草稿或倾向塞给军师 |
| `delegate_work` | 把接口已定死的独立模块派给执行员（`worker`） | 若执行员为纯 API 模型（返回 `status: "suggest"`），其不会改文件，需由你核实后落地修改 |
| `review_changes` | 对当前仓库改动执行两级分级代码审查（`PASS` / `BLOCK`） | 高危改动（金额/权限/删数据/对外发消息）传 `deep: true`；**最多审 2 轮**，第 2 轮仍有分歧交用户拍板 |
| `ask_deepseek` / `run_gpt_worker` / `run_gpt_review` | 兼容旧版调用的别名工具 | 新任务优先使用上面 5 个标准工具 |

## 2. Codex 宿主专属规范与边界

1. **避免同模型自审盲区**：你本身就是 Codex 宿主；建议将「架构军师（`advisor`）」优先配置为非 Codex 成员（如 DeepSeek、Gemini、通义千问、Kimi、Claude 等），真正发挥多模型跨视角互补优势。
2. **严禁递归套娃**：若当前会话处于被 `delegate_work` / `review_changes` 派出的子代理上下文（`M3T_DEPTH >= 1`），严禁再次调用任何多模型协同工具；服务端也会自动拦截。
3. **超时与长任务**：在 Codex 宿主模式下，单次工具调用默认受宿主超时上限钳制（约 3300 秒，且不改写用户共享配置文件），超时将干净终止子进程并返回清晰状态。
4. **安全红线**：所有 API 密钥仅从本机环境变量或 CLI 登录态读取，绝不落盘；传给纯 API 模型的 Git Diff 与写入历史的输出都会自动脱敏（`[REDACTED]`）。
5. **共享配置**：Codex 与 Antigravity 默认共用同一份本机多模型配置与历史记录（Windows 为 `%APPDATA%\multi-model-team`），在浏览器控制面板中修改后两端即时生效；DeepSeek Harness 默认使用独立隔离数据目录（也可按需指定同一目录共享）。
