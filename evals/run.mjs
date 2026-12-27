#!/usr/bin/env node
// `npm run eval`: does an agent that follows the learn-code skill teach well on real repositories?
// For each case in evals/cases.json: a scratch worktree of the pinned commit, the skill installed into it the way a
// team would (`learn-code install --repo`), and `learn-code` on PATH. Then the case's learner turns go through
// `claude -p` one by one (resuming the session), and each reply is graded from the transcript (evals/grade.mjs):
// commands that must have run, receipts that point at real lines, a question left for the learner, names the answer
// must contain. Afterwards the worktree must be as clean as it was: teaching never edits the learner's code.
// A case whose repository is not cloned here, or whose commit the clone does not have, is skipped (never fetched).
// Transcripts and replies are saved to ~/.learn-code/evals/<model>/<id>/.
//   node evals/run.mjs [--only <id>[,<id>]] [--repos <dir>[:<dir>]] [--model sonnet] [--budget 5] [--jobs 4] [--keep]
// Cases run concurrently (--jobs, default 4); the turns within one case stay sequential. Each result prints as its case ends.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync, execFile } from 'node:child_process';
import { parseArgs } from 'node:util';
import { ROOT, HOME } from '../packages/core/src/paths.mjs';
import { parseTranscript, gradeTurn } from './grade.mjs';
import { linkLocal } from '../packages/core/src/evidence/scratch.mjs';

const { values: o } = parseArgs({ options: { only: { type: 'string' }, repos: { type: 'string' }, model: { type: 'string' }, budget: { type: 'string' }, jobs: { type: 'string' }, keep: { type: 'boolean' } } });
const { cases } = JSON.parse(fs.readFileSync(new URL('./cases.json', import.meta.url), 'utf8'));
const MODEL = o.model || 'sonnet';
const BUDGET = o.budget || '5';
const JOBS = Math.max(1, Number.parseInt(o.jobs || '4', 10) || 4);
const OUT = path.join(HOME, 'evals', MODEL); // per model, so two models can run at once
// What a teaching agent may do: read, search, run learn-code, git and gh. Editing files is not on the list.
const TOOLS = ['Read', 'Grep', 'Glob', 'Skill', 'Bash(learn-code:*)', 'Bash(learn-code-media:*)', 'Bash(git:*)', 'Bash(gh:*)', 'Bash(ls:*)', 'Bash(wc:*)'];

const git = (dir, ...a) => spawnSync('git', ['-C', dir, ...a], { encoding: 'utf8', maxBuffer: 256 << 20 });
// git worktree add/remove on one repository fight over its lock files, so they run one at a time per clone.
const chains = new Map();
function worktreeGit(clone, ...a) {
  const run = () => new Promise((resolve) => execFile('git', ['-C', clone, ...a], { encoding: 'utf8' }, (e, _out, stderr) => resolve({ status: e ? 1 : 0, stderr })));
  const next = (chains.get(clone) || Promise.resolve()).then(run);
  chains.set(clone, next);
  return next;
}
const slugOf = (url) => (/[:/]([^/:]+\/[^/]+?)(\.git)?\/?$/.exec(url || '') || [])[1]?.toLowerCase();

// Every git clone in the folders to search (and their direct children), by owner/name of its origin.
function clones() {
  const home = os.homedir();
  const roots = [...(o.repos || process.env.LEARN_CODE_EVAL_REPOS || '').split(':').filter(Boolean), ...['StudioProjects', 'projects', 'code', 'src', 'dev', 'work', 'repos', ''].map((d) => path.join(home, d))];
  const found = new Map();
  const consider = (dir) => {
    if (!fs.existsSync(path.join(dir, '.git'))) return;
    const slug = slugOf(git(dir, 'remote', 'get-url', 'origin').stdout.trim());
    if (slug) (found.get(slug) || found.set(slug, []).get(slug)).push(dir);
  };
  for (const r of roots.map((x) => path.resolve(x.replace(/^~(?=$|\/)/, home)))) {
    if (!fs.existsSync(r)) continue;
    consider(r);
    let kids = [];
    try { kids = fs.readdirSync(r, { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith('.')); } catch { continue; }
    for (const d of kids) consider(path.join(r, d.name));
  }
  return found;
}

function claude(prompt, { cwd, env, resume }) {
  const args = ['-p', prompt, '--output-format', 'stream-json', '--verbose', '--model', MODEL, '--max-budget-usd', BUDGET,
    '--setting-sources', 'project', '--strict-mcp-config', '--allowedTools', ...TOOLS, ...(resume ? ['--resume', resume] : [])];
  return new Promise((resolve) => {
    let out = '', err = '';
    const child = spawn('claude', args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { err += b; });
    const timer = setTimeout(() => child.kill('SIGKILL'), 20 * 60 * 1000);
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out, err }); });
  });
}

async function runCase(c, clone) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-eval-')));
  const wt = path.join(base, path.basename(clone));
  const dir = path.join(OUT, c.id);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const fails = [];
  let cost = 0;
  try {
    const added = await worktreeGit(clone, 'worktree', 'add', '--detach', '--quiet', wt, c.commit);
    if (added.status !== 0) throw new Error(`git worktree add failed in ${clone}: ${added.stderr.trim()}`);
    // A teammate's checkout has its dependencies installed and its machine-local settings; a fresh worktree has neither.
    linkLocal(clone, wt, git(wt, 'ls-files').stdout.split('\n').filter(Boolean));
    const install = spawnSync(process.execPath, [path.join(ROOT, 'bin', 'learn-code.mjs'), 'install', '--repo', wt], { encoding: 'utf8' });
    if (install.status !== 0) throw new Error('Skill installation failed: ' + (install.stderr || install.error));
    const status = () => git(wt, 'status', '--porcelain').stdout;
    const clean = status();
    const bin = path.join(base, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, 'learn-code'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, 'bin', 'learn-code.mjs')}" "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, 'learn-code-media'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, '..', 'media', 'bin', 'learn-code-media.mjs')}" "$@"\n`, { mode: 0o755 });
    const env = { ...process.env, PATH: `${bin}${path.delimiter}${process.env.PATH}`, LEARN_CODE_HOME: path.join(base, 'home') };
    delete env.CLAUDECODE; // set when this runs inside a Claude Code session; the eval is a fresh one
    const files = git(wt, 'ls-files').stdout.split('\n').filter(Boolean);
    let session = null;
    const earlier = [];
    for (const [i, turn] of c.turns.entries()) {
      const log = path.join(dir, 'trace-' + (i + 1));
      const turnEnv = turn.expect.regression ? { ...env, LEARN_CODE_TRACE_LOG: log } : env;
      const r = await claude(turn.say, { cwd: wt, env: turnEnv, resume: session });
      if (turn.expect.video) {
        const runs = path.join(env.LEARN_CODE_HOME, 'runs');
        if (!fs.existsSync(runs) || !fs.readdirSync(runs).some(name => {
          const file = path.join(runs, name, 'video.mp4');
          return fs.statSync(file, { throwIfNoEntry: false })?.size > 0;
        })) fails.push('no rendered video in the temporary learning folder');
      }
      fs.writeFileSync(path.join(dir, `turn-${i + 1}.jsonl`), r.out);
      const t = parseTranscript(r.out);
      if (!t.sessionId && r.code !== 0) t.error = `claude exited ${r.code}: ${r.err.trim().split('\n').slice(-2).join(' | ')}`;
      session = t.sessionId || session;
      cost += t.cost;
      fs.writeFileSync(path.join(dir, `turn-${i + 1}.md`), `> ${turn.say}\n\nCommands:\n${t.commands.map((x) => '    ' + x.split('\n').join('\n    ')).join('\n')}\n\n${t.reply}\n`);
      const traces = fs.existsSync(log) ? fs.readdirSync(log).filter(f => /^t\d+\.json$/.test(f))
        .map(f => JSON.parse(fs.readFileSync(path.join(log, f), 'utf8'))) : [];
      const g = gradeTurn(t, turn.expect, { root: wt, files, earlier, traces, commit: c.commit });
      earlier.push(...t.commands);
      fails.push(...g.fails.map((f) => `turn ${i + 1}: ${f}`));
    }
    const after = status();
    if (after !== clean) fails.push(`the worktree changed: ${after.trim().split('\n').filter((l) => !clean.includes(l)).slice(0, 5).join('; ')}`);
  } catch (e) {
    fails.push(e.message);
  } finally {
    if (o.keep) console.log(`      kept ${wt}`);
    else { await worktreeGit(clone, 'worktree', 'remove', '--force', wt); fs.rmSync(base, { recursive: true, force: true }); }
  }
  return { fails, cost, dir };
}

const only = o.only === undefined ? null : new Set(o.only.split(','));
for (const id of only || []) if (!cases.some(c => c.id === id)) {
  console.error('Unknown eval case: ' + id);
  process.exit(2);
}
if (spawnSync('claude', ['--version']).status !== 0) { console.error('claude is not on PATH; the evals run the skill through `claude -p`.'); process.exit(2); }
const found = clones();
let passed = 0, failed = 0, skipped = 0, spent = 0;
const started = Date.now();
console.log(`model ${MODEL}, at most $${BUDGET} per turn, ${JOBS} cases at a time\n`);
const todo = [];
for (const c of cases) {
  if (only && !only.has(c.id)) continue;
  const dirs = found.get(c.repo.toLowerCase()) || [];
  const clone = dirs.find((d) => git(d, 'cat-file', '-e', `${c.commit}^{commit}`).status === 0);
  if (!clone) {
    skipped++;
    console.log(`skip  ${c.id}: ${dirs.length ? `${dirs.join(', ')} ${dirs.length > 1 ? 'do' : 'does'} not have ${c.commit.slice(0, 10)} (git fetch there)` : `no clone of ${c.repo} found (pass --repos <dir>)`}`);
    continue;
  }
  todo.push({ c, clone });
}
async function worker() {
  for (let job = todo.shift(); job; job = todo.shift()) {
    const { c, clone } = job;
    const t0 = Date.now();
    const { fails, cost, dir } = await runCase(c, clone);
    spent += cost;
    const secs = Math.round((Date.now() - t0) / 1000);
    if (fails.length) { failed++; console.log(`FAIL  ${c.id} (${secs}s, $${cost.toFixed(2)})\n${fails.map((f) => '      - ' + f).join('\n')}\n      transcripts: ${dir}\n      why this case exists: ${c.why}`); }
    else { passed++; console.log(`pass  ${c.id} (${secs}s, $${cost.toFixed(2)})`); }
  }
}
await Promise.all(Array.from({ length: Math.min(JOBS, todo.length) }, worker));
console.log(`\n${passed} passed, ${failed} failed, ${skipped} skipped; $${spent.toFixed(2)} spent, ${Math.round((Date.now() - started) / 1000)}s wall time`);
process.exit(failed || !passed ? 1 : 0);
