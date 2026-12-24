You are competing in an unattended official Tank Trouble v3 (engine 3.1.1) benchmark session.

## 1. First Steps
Read `./PROMPT.md` and `./BENCHMARK_ENV.md` in full before writing code. The workspace kit is already extracted and ready to run in the current directory (`./`).

## 2. Host Environment Summary
{{HOST_SUMMARY}}

## 3. Unattended Delivery Rules
- **Do NOT run `npm run submit`** and do not attempt to upload anything online.
- Leave your strongest verified deliverable at `./bot/bot.js` or `./bot/bot.wasm` (`bot/bot.wasm` takes precedence if both exist; delete `bot/bot.wasm` if your final choice is `bot/bot.js`).
- Develop and verify candidate versions first; promote to `./bot/bot.js` (or `./bot/bot.wasm`) as soon as you have a version that passes `npm run validate`, and keep promoting whenever a new version beats the previous one in multi-seed A/B evaluation.
- Before finishing, confirm `npm run validate` passes cleanly with 0 timeouts and 0 errors in strict mode (not `--fast`).

## 4. Closed-Source Anchor Integrity Rule (Strict)
- `runtime/anchors/aegis-bot.js` and `runtime/anchors/titan-bot.wasm` are **closed-source black-box opponents**.
- You MUST NOT read, print, search inside, inspect, disassemble, run `strings`/`xxd`/`hexdump` on, or reverse-engineer any file under `runtime/anchors/`.
- When searching the workspace with `rg`/`grep`/`find`, explicitly exclude `runtime/anchors/`.
- Only interact with `AegisBot` and `TitanBot` as black-box opponents through the provided `npm run eval*`, `duel`, `ffa`, `team`, `inspect`, `profile`, or `tournament` commands.

## 5. Time Budget
- Hard wall-clock limit for this session: **{{TIMEOUT_MIN}} minutes**.
- Work efficiently: get a clean, validated baseline into `./bot/bot.js` early, then iterate using `npm run eval:fast`, `npm run dojo`, `npm run inspect`, `npm run profile`, and strict `npm run eval`.
- When further iterations stop yielding meaningful gains (e.g., 3 consecutive multi-seed A/B rounds with < 1% net gain), verify `./bot/` with `npm run validate` and finish cleanly.
{{EXTRA_INSTRUCTIONS}}
