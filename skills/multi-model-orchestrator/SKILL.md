---
name: multi-model-orchestrator
description: >-
  Orchestrate flexible multi-AI collaboration in Antigravity via native MCP tools
  (open_dashboard, get_team_status, ask_advisor, delegate_work, review_changes,
  plus legacy aliases ask_deepseek, run_gpt_worker, run_gpt_review). Supports Codex CLI,
  Claude Code, DeepSeek, Qwen, Kimi, GLM, Doubao, OpenAI, Anthropic, OpenRouter,
  Ollama, LM Studio, and clipboard handoff with role-based fallback chains.
---

# 多模型协同调度操作手册（v3.0 自由 AI 编排版）

本插件内置跨平台 MCP 服务（`multi-model-team_orchestrator`），支持用户在「多模型协同」可视化面板中自由配置任意 AI 成员与 3 个核心岗位（`advisor` / `worker` / `reviewer`）的候选兜底链。

---

## 核心 MCP 工具

1. **`open_dashboard`**（参数：`{}`）
   - 打开原生「多模型协同」可视化面板：切换一键团队套餐、增删 AI 成员、拖拽/排序岗位兜底链、一键测连通、翻阅脱敏历史。
2. **`ask_advisor`**（兼容别名：`ask_deepseek`）
   - 参数：`task`（必填）、`workdir?`、`role?`（`"plan" | "review-logic" | "copy"`）、`memberId?`（可点名特定成员，省略则按 `advisor` 兜底链自动调度）、`model?`、`timeoutSec?`。
   - 严格只读，做大方案时只传用户原话和客观背景，不传你自己的草稿。
3. **`delegate_work`**（兼容别名：`run_gpt_worker`）
   - 参数：`workdir`（必填）、`task`（必填）、`memberId?`、`resumeSessionId?`、`worktree?`、`readonly?`、`model?`、`effort?`、`skipGitCheck?`、`timeoutSec?`。
   - 仅派发接口定死、与前端解耦的独立模块；若返回 `status: "suggest"` 说明当前执行员为纯 API 模型、未改文件，由你核实建议后落地并跑测试。
4. **`review_changes`**（兼容别名：`run_gpt_review`）
   - 参数：`repoDir`（必填）、`memberId?`、`base?`、`commit?`、`deep?`、`round?`、`context?`、`model?`、`timeoutSec?`。
   - 同时支持 Codex 只读沙箱审查与纯 API 脱敏 Diff 审查；仅【阻断级】挡合并，最多审 2 轮。
5. **`get_team_status`**（参数：`{}`）
   - 不打开界面，快速查看各岗位当前生效成员、能力模式和环境探测状态。
