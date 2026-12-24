# 坦克大战 Benchmark 复刻与横评

> 本文件是项目的总览入口（[CLAUDE.md](CLAUDE.md) 直接引用本文件，[README.md](README.md) / [README.zh-CN.md](README.zh-CN.md) 指向本文件）。

## 1. 项目目标

项目分为两个阶段：

1. **第一步（当前）**：先跑通 AGI Benchmark 的 **DeepSeek V4.1 Flash × Harness（Pi / DSH / Codex）** ，验证「初始化工作区 → 运行 Agent → 离线评测 → 生成榜单」的完整流程。
2. **第二步（后续）**：复用这套轻量框架，横向评测 **不同国产模型 × 不同 Harness** 的实战能力。

**核心评测任务**：向编程 Agent 提供一份干净的 Tank Trouble v3 工具包（`tank-trouble-v3-kit.tar.gz`），要求它在限定时间内编写一个坦克对战程序 `bot/bot.js`（或 `bot/bot.wasm`）。结束后归档其代码，使用工具包自带的评估套件进行 96 局对战测试，计算 Glicko-2 综合评分。

## 2. 目录隔离与结构（非常重要）

**核心原则：被测 Agent 的工作区绝不能建在本目录（`坦克大战/`）下面。**
因为 `pi`、`codex`、`dsh` 等工具会自动向上查找父目录中的 `CLAUDE.md`、`AGENT.md` 等配置文件与文档；若放在同一目录树下，会将控制端的研究资料和实验说明暴露给被测 Agent，造成上下文污染。

```text
坦克大战/                              ← 研究与评测控制端（被测 Agent 不可见）
├── AGENT.md                           # 本文件，项目总览
├── CLAUDE.md                          # 指向 AGENT.md
├── README.md                          # GitHub 入口（英文默认），指向 AGENT.md
├── README.zh-CN.md                    # README 中文版
├── assets/readme/                     # README 使用的演示 GIF 与结果图表
├── NEXTPLAN.md                        # 第二阶段（国产模型 × Harness 横评）计划
├── prompt.md                          # 统一首轮提示词
├── tank-trouble-v3-kit.tar.gz         # 工具包（唯一基准来源；已移除在线 submit 脚本）
├── scripts/                           # 运行、评测与锦标赛脚本
│   ├── run.mjs                        # 单次运行：解包 → 全新 Docker 容器内运行 Harness → 归档结果
│   ├── sandbox/                       # 被测容器镜像 Dockerfile + 模型 API 单一出口 gateway.mjs
│   ├── batch.mjs                      # 批量串行跑网格（含防休眠、断点续跑、自动评测）
│   ├── eval.mjs                       # 在独立评测目录执行 validate + 96 局评测 + 合规检查
│   └── tournament.mjs                 # 同侪锦标赛：所有 bot + 6 锚点互打，生成联合 Glicko-2 排名
├── runs/                              # 正式实验归档（bot + 日志 + 分数），不入仓
├── report/                            # 本地报告生成、中英文报告与 Cloudflare Pages 发布文件，不入仓
└── kit/                               # 解包后的工具包工作副本，不入仓

/tmp/tank-bench-work/<run-id>/         ← 被测 Agent 的隔离工作区（每次重新解压，归档后清理）
/tmp/tank-bench-eval/                  ← 干净的独立评测目录（与 Agent 工作区完全隔离）
```

> 第一轮预实验（r1，本机直跑，codex low/max 有跨会话污染，不与 r2 混比）未入仓。

## 3. 单次评测的 4 个步骤

1. **初始化工作区**：将 `tank-trouble-v3-kit.tar.gz` 解压到 `/tmp/tank-bench-work/<run-id>/`，写入 `BENCHMARK_ENV.md`（说明本机 CPU 核数、内存、时间限制与访问边界），并在工作区内执行 `git init` 以阻断向上级目录查找配置；随后复制进全新的 Docker 容器（`/workspace`，不挂载本机目录、只传模型 API key、只能连模型 API）。首次使用先构建镜像：`docker build -t tank-bench-agent:1 scripts/sandbox`。
2. **运行 Agent**：启动指定的 Harness（`pi` / `dsh` / `codex`），传入统一的 `prompt.md` 作为初始指令，并设置运行超时限制。**全程保留原生 JSONL 事件流（`events.jsonl`）**，便于事后统计轮数、工具调用、token 消耗及合规检查。
3. **归档产物**：运行结束后，将 `bot/` 下的交付代码、`events.jsonl`、`stderr.log` 和精简摘要 `meta.json` 归档到 `runs/<run-id>/`。
4. **离线评测**：将归档的 bot 复制到干净的 `/tmp/tank-bench-eval/` 目录中，执行校验与评估套件：
   ```bash
   npm run validate
   node ./runtime/cli-eval.js eval ./bot --mode suite --pairs 5 --seed 999111 --json
   ```
   约 15 秒–2 分钟出结果（共 96 局，对战 6 个固定锚点对手，其中包含闭源的 AegisBot 1800 分和 TitanBot 1950 分）。

## 4. 核心约束

1. **禁止访问闭源锚点**：`runtime/anchors/` 中的 `aegis-bot.js` 和 `titan-bot.wasm` 仅作为黑盒对手使用，**不得读取、打印、搜索或反编译**。
2. **禁止在线提交**：仓库内置工具包已移除 `submit.mjs` 与 `npm run submit`；若使用原始官方工具包，仍禁止运行 `npm run submit`。
3. **严格目录隔离**：控制端的文档与笔记不得放入被测 Agent 的工作区；离线评测也必须在干净的独立目录中进行，不能复用 Agent 工作区。
4. **最终评测禁用 `--fast`**：开发调试时 Agent 可使用 `eval:fast` 快速自测，但正式计分一律使用严格沙箱模式，并核对报告中 `totals.games === 96` 且对手名单包含 `TitanBot`。

## 5. 当前状态与下一步

- **第一阶段已收官**：DeepSeek-V4.1-Flash × 3 Harness（Pi / DSH / Codex）× 3 Effort（low / high / max）共 9 格全部完成（9/9 交付、0 断连、0 超时、全部合规），并完成 1,050 局 1v1 联合锦标赛；交互报告见 https://tank-bench.pages.dev/ 。
- **下一步**：开展「国产模型 × Harness」横向评测，详见 [NEXTPLAN.md](NEXTPLAN.md)。
