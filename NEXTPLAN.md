# NEXTPLAN：国产模型 × Harness 横向评测计划

> 状态：待启动（第一阶段 DeepSeek-V4.1-Flash 3×3 受控评测已收官，评测框架全链路就绪）

## 1. 当前已就绪的基线与资产

第一阶段已完成 **DeepSeek-V4.1-Flash (1214) × 3 Harness（Pi / DSH / Codex）× 3 Effort（low / high / max）** 全部 9 格会话 + 1,050 局 1v1 联合锦标赛（9/9 交付、0 断连、0 超时、全部合规），并留下了可直接复用的轻量基础设施：

- **自动化流水线**：`scripts/run.mjs`（隔离 `/tmp` 工作区解包 + 原生 JSONL 留档）、`scripts/batch.mjs`（串行防休眠 + 断点续跑）、`scripts/eval.mjs`（严格沙箱 96 局盲测 + 合规审计）、`scripts/tournament.mjs`（多 Bot + 6 官方锚点联合 Glicko-2 锦标赛）。
- **第一阶段交互报告**：已发布在 https://tank-bench.pages.dev/ （报告与可视化脚本不随本仓库开源）。

### 第一阶段对下一阶段的关键经验
1. **默认固定 `high` 档即可**：3×3 实验表明 `high` 档综合表现最佳，`max` 档无单调收益且显著增加费用；横评多模型时固定 `high` 档，可把每个模型的测试成本控制在较低水平。
2. **以“联合锦标赛互打”为主排名口径**：96 局盲测套件的 RD 偏宽（±82–94），容易出现排序抖动；多模型横评必须通过同侪锦标赛（RD ≈ ±30）来可靠排名。
3. **直连或稳定线路优先**：避免网络断连混入模型能力差异。

---

## 2. 下一阶段目标

复用现有轻量框架，开展 **「不同国产模型 × 不同 Harness」** 的受控横向评测：
- 在同一套 Tank Trouble `v3.1.1` 基准与同一坐标系（6 个固定锚点）下，对比各主流国产代码模型的**实战策略上限、开发效率、代码步耗与性价比**；
- 观察不同模型在不同 Harness（如 `pi`、`codex`、`dsh`、`claude`）上的适配差异；
- 结合会话成本与耗时做性价比分析。

---

## 3. 开跑前待拍板的 3 件事

1. **首批参评国产模型名单**（候选参考）：
   - `deepseek-v4-pro`（当前 `DEEPSEEK_API_KEY` 已直接支持）
   - Qwen 系列（如 Qwen3-Coder / Qwen3.5）
   - GLM 系列（如 GLM-4.7 / GLM-5）
   - Kimi 系列（如 Kimi K2 / K2.5）
   - MiniMax 系列（如 MiniMax M2 / M2.5）
2. **API 接入方式**：
   - 统一走中转（如环境变量已有 `AIHUBMIX_API_KEY`），还是分别配置各家官方 API Key + Base URL？
3. **横评矩阵规模**：
   - 每个模型测几个 Harness？（例如先固定 `effort=high`，每个模型跑 `pi` + `codex`（或加上 `claude` / `dsh`）共 2–3 格；按单格约 1–2 小时算，5 个模型 × 2 Harness ≈ 10 格，约 1 天串行跑完）。

---

## 4. 实施步骤（极简 3 步）

### Step 1 · 多模型配置与适配
- 新增 `models.json`：统一登记每个模型的 `id`、`displayName`、`baseUrl`、`apiKeyEnv`、`protocol`（`openai-chat` / `openai-responses` / `anthropic`）以及参考单价（用于准确折算成本）。
- 扩展 `scripts/run.mjs`（以及按需加入 `claude` 适配器）：读取 `models.json`，自动为 `pi` / `codex` / `dsh` / `claude` 生成隔离配置。
- 验收：对每个新接入模型跑 1 次 `--smoke`（3 分钟），确认 API 连通、事件流 JSONL 合法、能产出合法 `bot.js`。

### Step 2 · 串行跑完首批国产模型矩阵
- 使用 `scripts/batch.mjs`（套 `caffeinate -i` 防休眠、支持断点续跑）串行跑完目标 `模型 × Harness` 网格。
- 每跑完一格自动完成 `validate` + 96 局盲测 + 锚点合规扫描。

### Step 3 · 国产模型多模式联合锦标赛
- 运行多模式联合锦标赛（`1v1`、`ffa`、`2v2`，`--concurrency 2` 避免 worker 线程压力）：把全部国产模型 Bot 与 6 个官方锚点拉到一起互打，生成多模式综合 Glicko-2 排名与完整头对头胜率矩阵。

---

## 5. 后续可选加餐（标准横评完成后再考虑）

- **零改引擎新玩法**：基于现有 `v3.1.1` 引擎直接跑「8 国产模型同图吃鸡」和「跨模型 2v2 随机组队赛」（测无沟通队友配合与防友伤能力）。
- **自研 v4 特色赛道（与 v3.1.1 严格分轨）**：在独立分支探索**迷雾视野（Fog of War，局部可观测）**或**毒圈缩圈/占点**机制，挑战更高阶的状态估计与长期规划能力。
