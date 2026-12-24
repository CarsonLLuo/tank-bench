#!/usr/bin/env node
/**
 * 同侪锦标赛脚本：
 * 把 runs/ 下所有通过 validate 的 bot 与 6 个固定锚点一起拉进干净 kit 互相捉对厮杀，
 * 输出联合 Glicko-2 排名和头对头胜率矩阵。
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const KIT_TAR = path.join(ROOT_DIR, 'tank-trouble-v3-kit.tar.gz');
const RUNS_DIR = path.join(ROOT_DIR, 'runs');
const TOURN_BASE = '/tmp/tank-bench-tournament';

function parseArgs(argv) {
  const opts = {
    mode: '1v1',
    pairs: 5,
    seed: 20261203,
    concurrency: 4,
    out: path.join(RUNS_DIR, 'tournament.json'),
    runDirs: [],
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--mode') opts.mode = argv[++i];
    else if (a === '--pairs') opts.pairs = Number(argv[++i]);
    else if (a === '--seed') opts.seed = Number(argv[++i]);
    else if (a === '--concurrency') opts.concurrency = Number(argv[++i]);
    else if (a === '--out') opts.out = path.resolve(argv[++i]);
    else if (a === '-h' || a === '--help') {
      console.log(`Usage:
  node scripts/tournament.mjs [--mode 1v1|ffa|2v2] [--pairs 5] [--seed 20261203] [--concurrency 4] [run-dir ...]
  (Omit run-dir arguments to include all validated runs in runs/)`);
      process.exit(0);
    } else if (!a.startsWith('-')) {
      opts.runDirs.push(path.resolve(a));
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function collectParticipants(explicitDirs) {
  const dirs = explicitDirs.length > 0
    ? explicitDirs
    : fs.readdirSync(RUNS_DIR)
        .map((d) => path.join(RUNS_DIR, d))
        .filter((p) => fs.statSync(p).isDirectory());

  const bots = [];
  for (const dir of dirs) {
    const metaPath = path.join(dir, 'meta.json');
    const evalPath = path.join(dir, 'eval.json');
    if (!fs.existsSync(metaPath)) continue;
    const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    if (fs.existsSync(evalPath)) {
      const ev = JSON.parse(fs.readFileSync(evalPath, 'utf8'));
      if (!ev.checks?.validatePassed) {
        console.log(`[tournament] Skipping ${meta.runId} (validate failed)`);
        continue;
      }
    }
    const active = meta.activeDeliverable;
    if (!active) continue;
    const botPath = path.join(dir, 'deliverables', active);
    if (!fs.existsSync(botPath)) continue;
    bots.push({ label: meta.runId, file: botPath });
  }
  return bots;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const bots = collectParticipants(opts.runDirs);
  if (bots.length < 2) {
    throw new Error(`Need at least 2 validated bots in runs/, found ${bots.length}`);
  }

  const workDir = path.join(TOURN_BASE, `t-${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  try {
    console.log(`[tournament] Extracting clean kit to ${workDir}`);
    execFileSync('tar', ['-xzf', KIT_TAR, '-C', workDir]);

    const botArgs = bots.map((b) => `${b.label}=${b.file}`);
    console.log(`[tournament] Running ${opts.mode} tournament with ${bots.length} bots + 6 anchors (--pairs ${opts.pairs}, --seed ${opts.seed})...`);

    const raw = execFileSync(
      'node',
      [
        './runtime/cli-eval.js',
        'tournament',
        ...botArgs,
        '--with-anchors',
        '--mode', opts.mode,
        '--pairs', String(opts.pairs),
        '--seed', String(opts.seed),
        '--concurrency', String(opts.concurrency),
        '--json',
      ],
      {
        cwd: workDir,
        encoding: 'utf8',
        maxBuffer: 50 * 1024 * 1024,
      },
    );

    const report = JSON.parse(raw);
    fs.writeFileSync(opts.out, JSON.stringify(report, null, 2) + '\n', 'utf8');

    const standings = report.standings || report.ratings || [];
    console.log(`\n# Tournament Standings (${opts.mode}, pairs=${opts.pairs}, seed=${opts.seed})\n`);
    console.log('| Rank | Bot | Rating (±RD) | Anchor |');
    console.log('|---:|---|---:|---|');
    standings.forEach((s, idx) => {
      const name = s.name || s.id || s.botId;
      const rating = s.rating != null ? `${s.rating.toFixed(0)} ± ${(s.rd ?? 0).toFixed(0)}` : '-';
      const anchor = s.isAnchor || s.pinned ? 'yes' : '';
      console.log(`| ${idx + 1} | ${name} | ${rating} | ${anchor} |`);
    });
    console.log(`\n[tournament] Full JSON saved to ${opts.out}`);
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

main();
