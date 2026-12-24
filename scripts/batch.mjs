#!/usr/bin/env node
/**
 * 串行批量跑网格脚本：
 * - 自动按顺序跑完指定的 Harness × Effort 网格（支持断点续跑，已完成的 runId 自动跳过）
 * - 每跑完一格自动调用 eval.mjs 打分，并刷新 runs/REPORT.md
 * - macOS 下自动通过 caffeinate -i 防止休眠断网
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const RUNS_DIR = path.join(ROOT_DIR, 'runs');

function parseArgs(argv) {
  const opts = {
    model: 'deepseek-flash',
    harnesses: ['dsh', 'codex', 'pi'],
    efforts: ['low', 'high', 'max'],
    timeout: 240,
    tag: 'r1',
    smoke: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--model') opts.model = argv[++i];
    else if (a === '--harnesses') opts.harnesses = argv[++i].split(',').filter(Boolean);
    else if (a === '--efforts') opts.efforts = argv[++i].split(',').filter(Boolean);
    else if (a === '--timeout') opts.timeout = Number(argv[++i]);
    else if (a === '--tag') opts.tag = argv[++i];
    else if (a === '--smoke') opts.smoke = true;
    else if (a === '-h' || a === '--help') {
      console.log(`Usage:
  node scripts/batch.mjs [--model deepseek-flash] [--harnesses dsh,codex,pi]
                         [--efforts low,high,max] [--timeout 240] [--tag r1] [--smoke]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  return opts;
}

function runNodeScript(scriptRel, scriptArgs) {
  const isMac = os.platform() === 'darwin';
  const cmd = isMac ? 'caffeinate' : process.execPath;
  const args = isMac
    ? ['-i', process.execPath, path.join(ROOT_DIR, scriptRel), ...scriptArgs]
    : [path.join(ROOT_DIR, scriptRel), ...scriptArgs];

  const res = spawnSync(cmd, args, {
    cwd: ROOT_DIR,
    stdio: 'inherit',
  });
  return res.status ?? 1;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const jobs = [];
  for (const effort of opts.efforts) {
    for (const harness of opts.harnesses) {
      const runId = `${opts.model}__${harness}__${effort}__${opts.tag}`;
      jobs.push({ harness, effort, runId });
    }
  }

  console.log(`[batch] Planned ${jobs.length} runs (model=${opts.model}, timeout=${opts.timeout}m, tag=${opts.tag})`);
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const runDir = path.join(RUNS_DIR, job.runId);
    const metaPath = path.join(runDir, 'meta.json');
    const evalPath = path.join(runDir, 'eval.json');

    console.log(`\n[batch] === (${i + 1}/${jobs.length}) ${job.runId} ===`);
    if (fs.existsSync(metaPath) && fs.existsSync(evalPath)) {
      console.log(`[batch] Already completed & evaluated, skipping.`);
      continue;
    }

    if (!fs.existsSync(metaPath)) {
      const runArgs = [
        '--model', opts.model,
        '--harness', job.harness,
        '--effort', job.effort,
        '--timeout', String(opts.timeout),
        '--run-id', job.runId,
      ];
      if (opts.smoke) runArgs.push('--smoke');
      const code = runNodeScript('scripts/run.mjs', runArgs);
      if (code !== 0) {
        console.error(`[batch] run.mjs exited with ${code} for ${job.runId}, continuing to next job.`);
        continue;
      }
    }

    if (!fs.existsSync(evalPath) && fs.existsSync(metaPath)) {
      runNodeScript('scripts/eval.mjs', [path.relative(ROOT_DIR, runDir)]);
    }

    runNodeScript('scripts/report.mjs', ['--out', 'runs/REPORT.md']);
  }

  console.log('\n[batch] All jobs finished. Summary saved to runs/REPORT.md');
}

main();
