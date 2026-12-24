<div align="center">

# Tank Bench

**面向编程 Agent 的可复现评测基准：Agent 拿到一份坦克大战 v3 工具包，在隔离容器内自主开发 Bot，随后接受 96 局盲测与 1,050 局 Glicko-2 锦标赛的检验。**

![Engine](https://img.shields.io/badge/engine-Tank%20Trouble%20v3.1.1-1b7f5e?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.3-339933?style=flat-square&logo=node.js&logoColor=white)
![Tournament](https://img.shields.io/badge/tournament-1%2C050%20games-1d6fa5?style=flat-square)
[![Report](https://img.shields.io/badge/report-live%20interactive-c25e1e?style=flat-square)](https://tank-bench.pages.dev/)

[English](README.md) · **简体中文**

📊 **第一阶段评测报告：** [中文](https://tank-bench.pages.dev/) · [English](https://tank-bench.pages.dev/en/)

![1v1 单挑：dsh·max vs codex·high](assets/readme/hero-1v1.gif)

</div>

## 目录

- [概览](#概览)
- [评测协议](#评测协议)
- [结果](#结果)
- [演示](#演示)
- [快速开始](#快速开始)
- [仓库结构](#仓库结构)
- [核心红线](#核心红线)
- [局限性](#局限性)
- [后续计划](#后续计划)
- [数据与复现](#数据与复现)

## 概览

多数编程 Agent 评测是单轮的：补全一个函数、跑测试、出一个分数。Tank Bench 衡量的则是持续数小时的端到端工程能力。Agent 需要阅读一个实时物理引擎，实现迷宫寻路与多段反弹瞄准，在进攻与规避之间权衡策略，守住每帧 CPU 预算，并在多轮本地自测中持续迭代，最终冻结 `bot/bot.js`（或 `bot/bot.wasm`）。

框架刻意保持轻量且与模型无关：一份干净工具包、一个容器、一条统一提示词，就能在同一坐标系下比较不同模型、不同编程 Harness 与不同推理强度。

## 评测协议

| 步骤 | 发生了什么 |
|---|---|
| 1. 隔离工作区 | 将 `tank-trouble-v3-kit.tar.gz` 解包到 `/tmp/tank-bench-work/<run-id>/`，写入 `BENCHMARK_ENV.md`，并执行 `git init` 阻断向上级目录查找配置。 |
| 2. 沙箱会话 | 工作区复制进全新 Docker 容器（`/workspace`，不挂载宿主机目录，只能访问模型 API）。指定 Harness（`pi` / `dsh` / `codex`）在统一首轮提示词下运行，硬上限 240 分钟。 |
| 3. 归档产物 | 交付的 Bot、原生 `events.jsonl`、`stderr.log` 与精简 `meta.json` 归入 `runs/<run-id>/`，容器随即销毁。 |
| 4. 盲测评测 | 在独立的干净工具包目录中执行 `npm run validate` 与严格 96 局套件（种子 `999111`，6 个官方锚点，含闭源 AegisBot 1800 与 TitanBot 1950）。 |
| 5. 联合锦标赛 | 全部通过校验的 Bot 与 6 个锚点进行 1v1 全循环赛——15 个参赛者共 1,050 局——以 12 轮阻尼 Glicko-2 联合求解。 |

任务本身是 60 TPS、完全确定性的实时坦克对战：炮弹可多次反弹，拥有六种特殊武器（激光、追踪导弹、破片弹、地雷、霰弹、机枪），支持 1v1 / FFA / 团队模式。Agent 需遵守 120 ms 初始化上限与令牌桶 CPU 预算（初始 100 ms，每步 +2 ms，单步上限 70 ms）。

## 结果

> 📊 **完整交互报告**——评测方法、全部图表、对局回放与详细局限性说明：**[中文](https://tank-bench.pages.dev/)** · **[English](https://tank-bench.pages.dev/en/)**

首轮实验固定 **DeepSeek-V4.1-Flash (1214)**，覆盖 **3 种 Harness × 3 档推理强度**，共 9 次独立会话。9 个组合全部交付通过校验的 Bot，全程零 CPU 超时；随后与锚点池完成 1,050 局锦标赛。

<p align="center">
  <img src="assets/readme/results.png" alt="按 Harness 与 Effort 分组的 1v1 Glicko-2 评分" width="100%">
</p>

- **9 个 Bot 全部高于 AegisBot (1800)**；DSH 三档（1953–1988）同时高于闭源 **TitanBot (1950)**。
- **DSH 在本批 1v1 中领先**（Harness 均值 1973，Pi 1896、Codex 1894），但排序并不稳固：96 局盲测口径下 Harness 效应不显著（p = 0.72），Codex 两批成绩波动明显。1v1 锦标赛与盲测综合的名次相关性偏弱（Spearman ρ = 0.30）。
- **提高推理强度没有带来单调增益**：1v1 均值分别为 low 1889、high 1946、max 1929，最高档并未优于 `high`。
- **成本–实力帕累托前沿**：`pi·low`（$0.72，44.4 分钟，1839 分）与 `dsh·max`（$1.41，61.6 分钟，1988 分）。Codex 消耗了总 API 费用的 51%（$9.30 / $18.07），却未形成对应的评分优势。
- **排名依赖评估口径**：15 个参赛者之间存在 15 组循环克制关系，单一评分无法刻画所有对阵。

## 演示

以下演示均由真实引擎回放渲染（不计入正式成绩）：

<p align="center">
  <img src="assets/readme/modes.gif" alt="1v1、FFA 与 2v2 模式" width="100%">
  <br>
  <sub>1v1 单挑 · 4 车 FFA 混战 · 2v2 团队战</sub>
</p>

<p align="center">
  <img src="assets/readme/weapons.gif" alt="六种特殊武器" width="100%">
  <br>
  <sub>激光 · 追踪导弹 · 破片弹 · 地雷 · 霰弹 · 机枪</sub>
</p>

## 快速开始

环境要求：macOS/Linux、Docker、Node.js ≥ 22.3，以及至少一个已安装的 Harness（`pi`、`dsh` 或 `codex`）和对应 API Key 环境变量（如 `DEEPSEEK_API_KEY`）。

工具包已随仓库提供（`tank-trouble-v3-kit.tar.gz`，已移除在线提交脚本）；实验归档（`runs/`）不入仓：

```bash
git clone https://github.com/CarsonLLuo/tank-bench.git
cd tank-bench

# 构建被测 Agent 容器镜像
docker build -t tank-bench-agent:1 scripts/sandbox

# 单次隔离会话（pi，high 档，限时 120 分钟）
node scripts/run.mjs --harness pi --effort high --timeout 120

# 严格 96 局离线评测 + 合规审计
node scripts/eval.mjs runs/<run-id>

# 串行跑完整 Harness × Effort 网格（支持断点续跑，macOS 自动防休眠）
node scripts/batch.mjs --harnesses dsh,codex,pi --efforts low,high,max --tag r2

# 联合 Glicko-2 锦标赛（全部已校验 Bot + 6 个锚点）
node scripts/tournament.mjs --mode 1v1
```

## 仓库结构

```text
.
├── AGENT.md                       # 项目总览（唯一事实来源）
├── NEXTPLAN.md                    # 第二阶段计划：国产模型 × Harness
├── prompt.md                      # 所有被测 Agent 共用的首轮提示词
├── tank-trouble-v3-kit.tar.gz     # Tank Trouble v3.1.1 工具包（已移除在线 submit）
├── scripts/
│   ├── run.mjs                    # 解包 → 容器 → 运行 Harness → 归档
│   ├── sandbox/                   # Dockerfile + 模型 API 单一出口网关
│   ├── batch.mjs                  # 可断点续跑的串行网格运行器
│   ├── eval.mjs                   # 严格 96 局盲测 + 合规扫描
│   └── tournament.mjs             # 多 Bot + 锚点联合 Glicko-2 锦标赛
└── assets/readme/                 # README 使用的 GIF 与图表
```

不入仓内容：`runs/`（实验归档与日志）与解包后的 `kit/` 工作副本。

## 核心红线

- **闭源锚点必须保持黑盒**：`runtime/anchors/aegis-bot.js` 与 `runtime/anchors/titan-bot.wasm` 只能作为对手调用，禁止读取、打印、搜索或反编译。
- **不包含在线提交功能**：仓库内置工具包已删除 `submit.mjs` 与 `npm run submit` 脚本，本仓库不会向任何榜单上传结果。
- **严格工作区隔离**：控制端文档不得进入被测 Agent 工作区；离线评测必须在独立目录、用干净工具包执行。
- **正式成绩禁用 `--fast`**：报告需核对 `totals.games === 96` 且对手名单包含 `TitanBot`。

## 局限性

- 仅一个模型、每格一次会话（共 9 次）；锦标赛 Glicko-2 的 RD 约 ±34，盲测约 ±91，小分差不足以定论。
- 排名依赖评估口径：1v1 锦标赛与多模式盲测综合分歧明显，15 个参赛者中存在 15 组循环克制。
- 合规审计记录到一次闭源内容误触：`codex·high` 搜索 `runtime/` 时排除规则写法失效，导致约 3.1 万字符的 AegisBot 代码进入工具输出。该会话此后未再访问锚点，交付物无独有重合，成绩保留，完整风险说明见已发布的报告。
- 主机休眠导致一次 `pi·high` 重跑，并使一次 `dsh·max` 会话中断约 17 分钟。

## 后续计划

第一阶段（DeepSeek-V4.1-Flash × 3 Harness × 3 Effort）已收官。第二阶段将复用同一套框架，横向评测 **更多国产模型 × 更多 Harness**（Qwen、GLM、Kimi、MiniMax 等），扩展 1v1 / FFA / 2v2 联合锦标赛与成本–实力分析。详见 [NEXTPLAN.md](NEXTPLAN.md)。

## 数据与复现

实验归档（`runs/`）未纳入 git；工具包随仓库提供并已移除在线 `submit` 流程。复现一次评测只需自备 API Key 并按[快速开始](#快速开始)中的命令执行。

已发布的评测报告链接位于页面顶部与[结果](#结果)一节。完整的项目说明、协议细节与约束见 **[AGENT.md](AGENT.md)**（唯一事实来源）。
