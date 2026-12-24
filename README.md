<div align="center">

# Tank Bench

**A reproducible benchmark for coding agents: the agent gets a Tank Trouble v3 kit, writes a bot autonomously in an isolated container, then faces 96 blind games and a 1,050-game Glicko-2 tournament.**

![Engine](https://img.shields.io/badge/engine-Tank%20Trouble%20v3.1.1-1b7f5e?style=flat-square)
![Node](https://img.shields.io/badge/node-%E2%89%A5%2022.3-339933?style=flat-square&logo=node.js&logoColor=white)
![Tournament](https://img.shields.io/badge/tournament-1%2C050%20games-1d6fa5?style=flat-square)
[![Report](https://img.shields.io/badge/report-live%20interactive-c25e1e?style=flat-square)](https://tank-bench.pages.dev/)

**English** · [简体中文](README.zh-CN.md)

📊 **First campaign report:** [中文](https://tank-bench.pages.dev/) · [English](https://tank-bench.pages.dev/en/)

![1v1 duel: dsh·max vs codex·high](assets/readme/hero-1v1.gif)

</div>

## Contents

- [Overview](#overview)
- [Evaluation protocol](#evaluation-protocol)
- [Results](#results)
- [Demo](#demo)
- [Quick start](#quick-start)
- [Repository layout](#repository-layout)
- [Guardrails](#guardrails)
- [Limitations](#limitations)
- [Roadmap](#roadmap)
- [Data and reproducibility](#data-and-reproducibility)

## Overview

Most coding-agent evaluations are single-shot: the model completes a function, tests run, a number appears. Tank Bench instead measures end-to-end engineering over hours. The agent must read a real-time physics engine, implement maze navigation and bank-shot aiming, weigh aggression against evasion, respect a per-tick CPU budget, and iterate through its own local test matches before freezing `bot/bot.js` (or `bot/bot.wasm`).

The harness is deliberately small and model-agnostic: a clean kit, a container, and a fixed prompt are enough to compare models, coding harnesses, and reasoning-effort settings on the same coordinate system.

## Evaluation protocol

| Step | What happens |
|---|---|
| 1. Isolated workspace | `tank-trouble-v3-kit.tar.gz` is unpacked into `/tmp/tank-bench-work/<run-id>/`, a `BENCHMARK_ENV.md` is written, and `git init` blocks upward config lookup from parent directories. |
| 2. Sandboxed session | The workspace is copied into a fresh Docker container (`/workspace`, no host mounts, model API only). The selected harness (`pi` / `dsh` / `codex`) runs for up to 240 minutes on the same first-turn prompt. |
| 3. Archive | The delivered bot, native `events.jsonl`, `stderr.log`, and a slim `meta.json` are stored under `runs/<run-id>/`; the container is discarded. |
| 4. Blind evaluation | A separate clean kit directory runs `npm run validate` plus the strict 96-game suite (seed `999111`, 6 official anchors, including closed-source AegisBot 1800 and TitanBot 1950). |
| 5. Tournament | All validated bots and the 6 anchors play a full 1v1 round robin — 1,050 games across 15 entrants — solved jointly with damped Glicko-2 (12 iterations). |

The task itself is a 60 TPS deterministic tank battle with ricocheting shells, six special weapons (laser, homing missile, frag bomb, mine, shotgun, gatling gun), and 1v1 / FFA / team modes. Agents get a strict 120 ms init budget and a token-bucket CPU budget (100 ms initial, +2 ms per tick, 70 ms max per step).

## Results

> 📊 **Full interactive report** — methodology, all charts, game replays, and detailed caveats: **[中文](https://tank-bench.pages.dev/)** · **[English](https://tank-bench.pages.dev/en/)**

The first campaign ran **DeepSeek-V4.1-Flash (1214)** across **3 harnesses × 3 reasoning efforts** — 9 independent sessions, all delivered a valid bot with zero CPU timeouts, and 1,050 tournament games were played against the anchor pool.

<p align="center">
  <img src="assets/readme/results.png" alt="1v1 Glicko-2 ratings by harness and effort" width="100%">
</p>

- **All 9 bots beat AegisBot (1800)**; the three DSH bots (1953–1988) also finish above the closed-source **TitanBot (1950)**.
- **DSH leads on 1v1 in this batch** (harness mean 1973 vs Pi 1896 and Codex 1894), but the ordering is provisional: the 96-game blind suite shows no significant harness effect (p = 0.72), and Codex's two batches differed noticeably. Ranking on 1v1 vs blind composite is weakly correlated (Spearman ρ = 0.30).
- **More reasoning effort does not monotonically help**: 1v1 means are 1889 (low), 1946 (high), 1929 (max); the highest setting was not better than `high`.
- **Cost–strength Pareto frontier**: `pi·low` ($0.72, 44.4 min, 1839) and `dsh·max` ($1.41, 61.6 min, 1988). Codex consumed 51% of total API spend ($9.30 of $18.07) without a matching rating edge.
- **Evaluation lens matters**: 15 cyclic dominance relations exist among the 15 entrants, so a single rating cannot capture every matchup.

## Demo

Recorded demo clips rendered from real engine replays (not scored):

<p align="center">
  <img src="assets/readme/modes.gif" alt="1v1, FFA and 2v2 modes" width="100%">
  <br>
  <sub>1v1 duel · 4-tank FFA · 2v2 team play</sub>
</p>

<p align="center">
  <img src="assets/readme/weapons.gif" alt="Six special weapons" width="100%">
  <br>
  <sub>Laser · homing missile · frag bomb · mine · shotgun · gatling gun</sub>
</p>

## Quick start

Requirements: macOS/Linux, Docker, Node.js ≥ 22.3, and at least one harness installed (`pi`, `dsh`, or `codex`) with the matching API key in the environment (e.g. `DEEPSEEK_API_KEY`).

The Tank Trouble v3 kit is bundled in this repository as `tank-trouble-v3-kit.tar.gz` with its online submission script removed. Run archives (`runs/`) are not committed:

```bash
git clone https://github.com/CarsonLLuo/tank-bench.git
cd tank-bench

# Build the agent container image
docker build -t tank-bench-agent:1 scripts/sandbox

# One isolated session (pi, effort=high, 120 min budget)
node scripts/run.mjs --harness pi --effort high --timeout 120

# Strict 96-game offline evaluation + audit
node scripts/eval.mjs runs/<run-id>

# Serially run a full harness × effort grid (resumable, caffeinate on macOS)
node scripts/batch.mjs --harnesses dsh,codex,pi --efforts low,high,max --tag r2

# Joint Glicko-2 tournament (all validated runs + 6 anchors)
node scripts/tournament.mjs --mode 1v1
```

## Repository layout

```text
.
├── AGENT.md                       # Project overview (single source of truth, Chinese)
├── NEXTPLAN.md                    # Phase 2 plan: Chinese models × harnesses
├── prompt.md                      # Shared first-turn prompt given to every agent
├── tank-trouble-v3-kit.tar.gz     # Tank Trouble v3.1.1 kit (online submit removed)
├── scripts/
│   ├── run.mjs                    # Unpack → container → harness → archive
│   ├── sandbox/                   # Dockerfile + single-exit API gateway
│   ├── batch.mjs                  # Resumable serial grid runner
│   ├── eval.mjs                   # Strict 96-game blind eval + compliance scan
│   └── tournament.mjs             # Multi-bot + anchors Glicko-2 tournament
└── assets/readme/                 # GIFs and chart used in this README
```

Not committed: `runs/` (experiment archives and logs) and the unpacked `kit/` working copy.

## Guardrails

- **Closed-source anchors stay black-box.** `runtime/anchors/aegis-bot.js` and `runtime/anchors/titan-bot.wasm` may only be played against; reading, printing, searching, or disassembling them is prohibited.
- **No leaderboard uploads.** The bundled kit has the original `submit.mjs` and `npm run submit` script removed; nothing in this repository uploads results online.
- **Workspace isolation is strict.** Control-side docs never enter the agent workspace, and offline evaluation always runs in a fresh directory with a clean kit.
- **Formal scores use the strict sandbox**, never `--fast`; every report is checked for `totals.games === 96` and `TitanBot` in the opponent list.

## Limitations

- One model, one session per cell (9 sessions total); Glicko-2 RDs are about ±34 in the tournament and ±91 in the blind suite, so small gaps are not decisive.
- Ranking quality depends on the lens: 1v1 tournament and multi-mode blind composite disagree substantially, and 15 cyclic dominance triples exist among the 15 entrants.
- Compliance audit found one accidental anchor exposure: `codex·high` wrote a broken exclude pattern while searching `runtime/` and an AegisBot excerpt landed in tool output (~31k chars). The session did not touch anchors afterwards, no unique overlap remained in the deliverable, and the score was kept. The published report documents the risk in full.
- Host sleep invalidated one `pi·high` run (rerun) and paused one `dsh·max` session for ~17 minutes.

## Roadmap

Phase 1 (DeepSeek-V4.1-Flash × 3 harnesses × 3 efforts) is complete. Phase 2 extends the same stack to **more Chinese models × more harnesses** (Qwen, GLM, Kimi, MiniMax, …) with 1v1 / FFA / 2v2 tournaments and cost–strength analysis. See [NEXTPLAN.md](NEXTPLAN.md) for the plan (in Chinese).

## Data and reproducibility

Experiment archives (`runs/`) are not committed; the kit tarball is bundled with the online `submit` flow stripped out. Reproducing a campaign only requires an API key and the commands in [Quick start](#quick-start).

The published report is linked at the top of this page and under [Results](#results). For the complete project specification, protocol details, and constraints, see **[AGENT.md](AGENT.md)** (Chinese; canonical).
