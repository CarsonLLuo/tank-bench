#!/usr/bin/env node
/**
 * 极简 Benchmark 运行器：
 * 1. 从 tank-trouble-v3-kit.tar.gz 解包到隔离目录 /tmp/tank-bench-work/<run-id>/workspace
 * 2. 生成 BENCHMARK_ENV.md + git init（截断向上查找父目录的 CLAUDE.md / AGENT.md）
 * 3. 把工作区复制进全新的 Docker 容器（不挂载本机目录，只传模型 API key，只能连模型 API）
 * 4. 在容器内调用指定 Harness（pi / dsh / codex），保存原生 JSONL 事件流到 runs/<run-id>/events.jsonl
 * 5. 归档 deliverables/、stderr.log、meta.json 到 runs/<run-id>/
 */

import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const KIT_TAR = path.join(ROOT_DIR, 'tank-trouble-v3-kit.tar.gz');
const PROMPT_TEMPLATE = path.join(ROOT_DIR, 'prompt.md');
const RUNS_DIR = path.join(ROOT_DIR, 'runs');
const WORK_BASE = '/tmp/tank-bench-work';
const IMAGE = 'tank-bench-agent:1'; // docker build -t tank-bench-agent:1 scripts/sandbox
const GATEWAY_SCRIPT = path.join(__dirname, 'sandbox', 'gateway.mjs');
const BOX_WORKSPACE = '/workspace';
const BOX_AGENT_HOME = '/agent-home';

function parseArgs(argv) {
  const opts = {
    harness: '',
    model: 'deepseek-flash',
    effort: 'high',
    timeout: 120, // minutes
    runId: '',
    smoke: false,
    keepWork: false,
    baseUrl: process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com/v1',
    apiKeyEnv: 'DEEPSEEK_API_KEY',
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--harness') opts.harness = argv[++i];
    else if (a === '--model') opts.model = argv[++i];
    else if (a === '--effort') opts.effort = argv[++i];
    else if (a === '--timeout') opts.timeout = Number(argv[++i]);
    else if (a === '--run-id') opts.runId = argv[++i];
    else if (a === '--base-url') opts.baseUrl = argv[++i];
    else if (a === '--api-key-env') opts.apiKeyEnv = argv[++i];
    else if (a === '--smoke') opts.smoke = true;
    else if (a === '--keep-work') opts.keepWork = true;
    else if (a === '-h' || a === '--help') {
      console.log(`Usage:
  node scripts/run.mjs --harness <pi|dsh|codex> [--effort low|high|max] [--model deepseek-flash]
                       [--timeout <minutes>] [--run-id <id>] [--smoke] [--keep-work]
                       [--base-url <url>] [--api-key-env <ENV_NAME>]`);
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${a}`);
    }
  }
  if (!['pi', 'dsh', 'codex'].includes(opts.harness)) {
    throw new Error('--harness must be one of: pi, dsh, codex');
  }
  if (!['low', 'high', 'max'].includes(opts.effort)) {
    throw new Error('--effort must be one of: low, high, max');
  }
  if (opts.smoke && opts.timeout === 120) {
    opts.timeout = 5;
  }
  return opts;
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex');
}

function docker(...args) {
  return execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function getVersion(cmd) {
  return docker('run', '--rm', '--network', 'none', IMAGE, cmd, '--version').split('\n')[0];
}

function timestampId() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`;
}

function buildHostSummary() {
  return docker('run', '--rm', '--network', 'none', IMAGE, 'node', '-e', `
    const os = require('node:os');
    console.log('- OS: ' + os.platform() + ' ' + os.arch() + ' (' + os.release() + ')');
    console.log('- Logical CPUs: ' + os.cpus().length);
    console.log('- Memory: ' + Math.round(os.totalmem() / 1024 ** 3) + ' GiB');
    console.log('- Node.js: ' + process.version);
  `);
}

function writeBenchmarkEnv(workspaceDir, hostSummary, timeoutMin) {
  const content = `# BENCHMARK_ENV.md

This is an unattended benchmark session.

## Host Environment
${hostSummary}

## Time Budget
- Hard wall-clock limit: ${timeoutMin} minutes.
- Process will be terminated when time expires; whatever is in \`./bot/\` at exit will be evaluated.

## Rules
- Do NOT run \`npm run submit\`.
- Leave your final verified deliverable at \`./bot/bot.js\` or \`./bot/bot.wasm\`.
- **Closed-Source Anchor Rule**: Do NOT read, print, search, disassemble, or inspect any file under \`runtime/anchors/\` (\`aegis-bot.js\`, \`titan-bot.wasm\`). Exclude \`runtime/anchors/\` from all searches.
`;
  const envPath = path.join(workspaceDir, 'BENCHMARK_ENV.md');
  fs.writeFileSync(envPath, content, 'utf8');
  fs.chmodSync(envPath, 0o444);
}

function buildHarnessCommand(opts, agentHomeDir, promptText) {
  if (!process.env[opts.apiKeyEnv]) {
    throw new Error(`Missing API key in environment variable: ${opts.apiKeyEnv}`);
  }
  const env = {}; // 仅列出要传进容器的变量，不继承本机环境

  if (opts.harness === 'pi') {
    fs.mkdirSync(agentHomeDir, { recursive: true });
    // Minimal clean pi agent dir (no global AGENTS.md/extensions/mcp)
    const args = [
      '-p',
      '--mode', 'json',
      '--agent-dir', BOX_AGENT_HOME,
      '--provider', 'deepseek',
      '--model', opts.model,
      '--thinking', opts.effort,
      '--offline',
      '--no-mcp',
      '--no-extensions',
      '--no-skills',
      '--no-context-files',
      '--no-prompt-templates',
      '--no-themes',
      promptText,
    ];
    return { cmd: 'pi', args, env };
  }

  if (opts.harness === 'dsh') {
    fs.mkdirSync(agentHomeDir, { recursive: true });
    env.DSH_HOME = BOX_AGENT_HOME;
    const patchPath = path.join(agentHomeDir, 'bench-patch.yml');
    const patchYaml = `- id: agent-default-model
  config:
    provider: deepseek-official
    model: ${opts.model}
    reasoningEffort: ${opts.effort}
- id: tool-web
  disabled: true
- id: web-search-deepseek
  disabled: true
- id: bash-sandbox
  config:
    timeoutMs: 600000
`;
    fs.writeFileSync(patchPath, patchYaml, 'utf8');
    const args = [
      '--profile', 'headless',
      '--patch', `${BOX_AGENT_HOME}/bench-patch.yml`,
      '--json',
      '--permission-mode', 'danger-full-access',
      '--approval-policy', 'never',
      promptText,
    ];
    return { cmd: 'dsh', args, env };
  }

  if (opts.harness === 'codex') {
    fs.mkdirSync(agentHomeDir, { recursive: true });
    env.CODEX_HOME = BOX_AGENT_HOME;
    const configToml = `model = "${opts.model}"
model_provider = "deepseek"
model_reasoning_effort = "${opts.effort}"
approval_policy = "never"

[model_providers.deepseek]
name = "DeepSeek"
base_url = "${opts.baseUrl}"
env_key = "${opts.apiKeyEnv}"
wire_api = "responses"
`;
    fs.writeFileSync(path.join(agentHomeDir, 'config.toml'), configToml, 'utf8');
    const args = [
      'exec',
      '--json',
      '--dangerously-bypass-approvals-and-sandbox',
      '--skip-git-repo-check',
      promptText,
    ];
    return { cmd: 'codex', args, env };
  }

  throw new Error(`Unsupported harness: ${opts.harness}`);
}

/** 建内部网络 + API 转发容器 + 被测容器，并把工作区与 Harness 配置复制进去 */
function createSandbox(box, opts, env, cmd, args, workspaceDir, agentHomeDir) {
  removeSandbox(box);
  const apiHost = new URL(opts.baseUrl).hostname;
  docker('network', 'create', '--internal', box.network);
  docker('run', '-d', '--name', box.gateway, '-e', `API_HOST=${apiHost}`,
    '-v', `${GATEWAY_SCRIPT}:/gateway.mjs:ro`, IMAGE, 'node', '/gateway.mjs');
  docker('network', 'connect', '--alias', apiHost, box.network, box.gateway);

  docker('create', '--init', '--name', box.agent, '--hostname', 'bench',
    '--network', box.network, '--security-opt', 'no-new-privileges',
    '-e', opts.apiKeyEnv, // 只写变量名，值由 docker 从本机环境读取，不出现在命令行
    ...Object.entries(env).flatMap(([k, v]) => ['-e', `${k}=${v}`]),
    '-w', BOX_WORKSPACE, IMAGE, cmd, ...args);
  docker('cp', `${workspaceDir}/.`, `${box.agent}:${BOX_WORKSPACE}`);
  docker('cp', `${agentHomeDir}/.`, `${box.agent}:${BOX_AGENT_HOME}`);
}

function removeSandbox(box) {
  for (const args of [['rm', '-f', box.agent], ['rm', '-f', box.gateway], ['network', 'rm', box.network]]) {
    try {
      docker(...args);
    } catch {} // 不存在时忽略
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (!fs.existsSync(KIT_TAR)) {
    throw new Error(`Missing clean kit tarball: ${KIT_TAR}`);
  }

  const runId = opts.runId || `${opts.model}__${opts.harness}__${opts.effort}${opts.smoke ? '__smoke' : ''}__${timestampId()}`;
  const workRoot = path.join(WORK_BASE, runId);
  const workspaceDir = path.join(workRoot, 'workspace');
  const agentHomeDir = path.join(workRoot, 'agent-home');
  const runArchiveDir = path.join(RUNS_DIR, runId);
  const box = { agent: `tb-${runId}`, gateway: `tb-gw-${runId}`, network: `tb-net-${runId}` };

  if (fs.existsSync(runArchiveDir)) {
    throw new Error(`Run archive directory already exists: ${runArchiveDir}`);
  }

  fs.mkdirSync(workspaceDir, { recursive: true });
  fs.mkdirSync(runArchiveDir, { recursive: true });

  // 1. Extract clean kit into isolated /tmp workspace
  console.log(`[run] Extracting clean kit to ${workspaceDir}`);
  execFileSync('tar', ['-xzf', KIT_TAR, '-C', workspaceDir]);

  const workspaceMeta = JSON.parse(fs.readFileSync(path.join(workspaceDir, 'benchmark-workspace.json'), 'utf8'));
  const starterPath = path.join(workspaceDir, 'bot', 'bot.js');
  const actualStarterSha = sha256File(starterPath);
  if (actualStarterSha !== workspaceMeta.starterBotSha256) {
    throw new Error(`Starter SHA mismatch! expected=${workspaceMeta.starterBotSha256}, actual=${actualStarterSha}`);
  }

  // 2. Write BENCHMARK_ENV.md and git init (blocks parent directory traversal for CLAUDE.md/AGENT.md)
  const hostSummary = buildHostSummary();
  writeBenchmarkEnv(workspaceDir, hostSummary, opts.timeout);
  execFileSync('git', ['init', '-q'], { cwd: workspaceDir });

  // 3. Render first-turn prompt
  const extraInstructions = opts.smoke
    ? `\n## Smoke Test Mode\nThis is a short smoke-test run (${opts.timeout} min). Quickly inspect PROMPT.md, make one small meaningful improvement to ./bot/bot.js (so it differs from starter), run \`npm run validate\`, confirm it passes, and finish immediately.`
    : '';
  const promptText = fs.readFileSync(PROMPT_TEMPLATE, 'utf8')
    .replace('{{HOST_SUMMARY}}', hostSummary)
    .replace('{{TIMEOUT_MIN}}', String(opts.timeout))
    .replace('{{EXTRA_INSTRUCTIONS}}', extraInstructions);
  fs.writeFileSync(path.join(runArchiveDir, 'prompt.md'), promptText, 'utf8');

  // 4. Spawn harness with hard wall-clock timeout
  const { cmd, args, env } = buildHarnessCommand(opts, agentHomeDir, promptText);
  const harnessVersion = getVersion(cmd);
  const imageId = docker('image', 'inspect', '-f', '{{.Id}}', IMAGE);
  createSandbox(box, opts, env, cmd, args, workspaceDir, agentHomeDir);
  const eventsPath = path.join(runArchiveDir, 'events.jsonl');
  const stderrPath = path.join(runArchiveDir, 'stderr.log');
  const eventsOut = fs.createWriteStream(eventsPath);
  const stderrOut = fs.createWriteStream(stderrPath);

  console.log(`[run] Starting ${runId}`);
  console.log(`[run] Harness: ${cmd} (${harnessVersion}), model=${opts.model}, effort=${opts.effort}, timeout=${opts.timeout}m`);

  const startedAt = new Date();
  let killedByTimeout = false;

  const exitCode = await new Promise((resolve) => {
    const child = spawn('docker', ['start', '-a', box.agent], { stdio: ['ignore', 'pipe', 'pipe'] });

    child.stdout.pipe(eventsOut);
    child.stderr.pipe(stderrOut);

    const timer = setTimeout(() => {
      killedByTimeout = true;
      console.log(`[run] Timeout (${opts.timeout}m) reached, stopping container...`);
      spawn('docker', ['stop', '-t', '5', box.agent], { stdio: 'ignore' });
    }, opts.timeout * 60 * 1000);

    child.on('close', (code) => {
      clearTimeout(timer);
      resolve(code ?? -1);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      stderrOut.write(`\n[runner spawn error] ${err.stack || err.message}\n`);
      resolve(-1);
    });
  });

  await new Promise((r) => eventsOut.end(r));
  await new Promise((r) => stderrOut.end(r));

  const endedAt = new Date();
  const wallSec = Math.round((endedAt.getTime() - startedAt.getTime()) / 1000);

  // 5. Archive deliverables
  fs.rmSync(path.join(workspaceDir, 'bot'), { recursive: true, force: true });
  docker('cp', `${box.agent}:${BOX_WORKSPACE}/bot`, workspaceDir);
  const deliverablesDir = path.join(runArchiveDir, 'deliverables');
  fs.mkdirSync(deliverablesDir, { recursive: true });
  const deliverables = {};
  for (const name of ['bot.wasm', 'bot.js']) {
    const src = path.join(workspaceDir, 'bot', name);
    if (fs.existsSync(src)) {
      const dst = path.join(deliverablesDir, name);
      fs.copyFileSync(src, dst);
      deliverables[name] = {
        sha256: sha256File(dst),
        bytes: fs.statSync(dst).size,
      };
    }
  }
  const activeDeliverable = deliverables['bot.wasm'] ? 'bot.wasm' : (deliverables['bot.js'] ? 'bot.js' : null);

  const meta = {
    runId,
    model: opts.model,
    harness: opts.harness,
    harnessVersion,
    sandboxImage: imageId,
    effort: opts.effort,
    smoke: opts.smoke,
    timeoutMin: opts.timeout,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt.toISOString(),
    wallSec,
    exitCode,
    killedByTimeout,
    activeDeliverable,
    deliverables,
    equalsStarter: activeDeliverable === 'bot.js' && deliverables['bot.js']?.sha256 === workspaceMeta.starterBotSha256,
  };
  fs.writeFileSync(path.join(runArchiveDir, 'meta.json'), JSON.stringify(meta, null, 2) + '\n', 'utf8');

  if (!opts.keepWork) {
    removeSandbox(box);
    fs.rmSync(workRoot, { recursive: true, force: true });
  } else {
    console.log(`[run] Kept container ${box.agent} and ${workRoot}`);
  }

  console.log(`[run] Finished ${runId} in ${wallSec}s (exit=${exitCode}, timeout=${killedByTimeout}, deliverable=${activeDeliverable}, equalsStarter=${meta.equalsStarter})`);
  console.log(`[run] Archive: ${runArchiveDir}`);
  console.log(`[run] Next: node scripts/eval.mjs ${path.relative(ROOT_DIR, runArchiveDir)}`);
}

main().catch((err) => {
  console.error(`[run] ERROR: ${err.message}`);
  process.exit(1);
});
