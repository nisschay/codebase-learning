// Scratch worktrees and bounded command runs. Anything that changes or runs code to learn from it happens in a
// detached worktree of the commit under the system temp folder, and the worktree is always removed: on success, on
// error, and on Ctrl-C. A copy left by a process that was killed outright (SIGKILL, a shell timeout) is removed by
// the next run: each scratch folder names its process in OWNER.
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const live = new Set(); // worktrees to remove if the process is interrupted

// Two traces at once share one .git, and git fails fast on its lock files. Retries fn() a few times, with a short
// growing pause, when the failure is a lock; any other error, and the last lock error, is thrown.
function retryOnLock(fn, { tries = 5, waitMs = 100 } = {}) {
  for (let i = 1; ; i++) {
    try { return fn(); } catch (e) {
      if (i >= tries || !/\.lock|could not lock/i.test(`${e.stderr || ''}${e.message}`)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, waitMs * i);
    }
  }
}

function remove({ root, dir, wt }) {
  try { retryOnLock(() => execFileSync('git', ['-C', root, 'worktree', 'remove', '--force', wt], { stdio: ['ignore', 'ignore', 'pipe'] })); } catch {
    // Already half gone: delete the folder, then let git forget worktrees whose folder is missing.
    fs.rmSync(wt, { recursive: true, force: true });
    try { execFileSync('git', ['-C', root, 'worktree', 'prune'], { stdio: 'ignore' }); } catch { /* nothing more to do */ }
  }
  fs.rmSync(dir, { recursive: true, force: true });
}

const PREFIX = 'learn-code-scratch-', OWNER = '.learn-code-owner';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };

// Scratch folders whose process is gone. One with no owner file (from before owners were written) counts as gone
// once it is a day old. Each worktree is removed through the repository it belongs to, read from its .git file.
function sweep() {
  const tmp = fs.realpathSync(os.tmpdir());
  let names = [];
  try { names = fs.readdirSync(tmp).filter((n) => n.startsWith(PREFIX)); } catch { return; }
  for (const n of names) {
    const dir = path.join(tmp, n);
    try {
      const owner = fs.existsSync(path.join(dir, OWNER)) ? Number(fs.readFileSync(path.join(dir, OWNER), 'utf8')) : null;
      if (owner ? alive(owner) : Date.now() - fs.statSync(dir).mtimeMs < 864e5) continue;
      for (const w of fs.readdirSync(dir).filter((x) => x !== OWNER)) {
        const wt = path.join(dir, w);
        let gitdir = null;
        try { gitdir = /^gitdir: (.+)$/m.exec(fs.readFileSync(path.join(wt, '.git'), 'utf8'))?.[1]; } catch { /* never became a worktree */ }
        const root = gitdir && path.resolve(gitdir.trim(), '..', '..', '..');
        if (root && fs.existsSync(root)) remove({ root, dir, wt });
      }
      fs.rmSync(dir, { recursive: true, force: true });
    } catch { /* another run is sweeping it, or it is not ours to judge */ }
  }
}

function onSignal(sig) {
  for (const s of live) remove(s);
  live.clear();
  process.exit(sig === 'SIGINT' ? 130 : 143);
}

// Keep workspace dependencies in the copy. A link to the entire dependency tree would
// resolve local packages back into the learner's checkout.
function linkPackages(root, wt, from, to, scoped = false) {
  fs.mkdirSync(to);
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name), dest = path.join(to, entry.name);
    if (!scoped && entry.isDirectory() && entry.name.startsWith('@')) {
      linkPackages(root, wt, src, dest, true);
      continue;
    }
    let target = src;
    if (entry.isSymbolicLink() && fs.existsSync(src)) {
      const rel = path.relative(root, fs.realpathSync(src));
      if (rel !== '..' && !rel.startsWith('../') && !rel.split(path.sep).includes('node_modules')) target = path.join(wt, rel);
    }
    fs.symlinkSync(target, dest);
  }
}

// What a checkout has that a fresh worktree of it lacks, since neither is committed: installed dependencies
// (node_modules beside each package.json, and a virtualenv at the top, linked) and machine-local build settings (an
// Android local.properties naming the SDK, copied). So a command the repo documents as `.venv/bin/pytest` runs too.
export function linkLocal(root, wt, files) {
  for (const v of ['.venv', 'venv']) {
    const from = path.join(root, v), to = path.join(wt, v);
    if (fs.existsSync(path.join(from, 'pyvenv.cfg')) && !fs.existsSync(to)) fs.symlinkSync(from, to);
  }
  for (const f of files.filter((x) => /(^|\/)package\.json$/.test(x) && !x.includes('node_modules/'))) {
    const nm = path.join(path.dirname(f), 'node_modules');
    const from = path.join(root, nm), to = path.join(wt, nm);
    if (fs.existsSync(from) && !fs.existsSync(to)) linkPackages(root, wt, from, to);
  }
  for (const f of ['local.properties']) {
    const from = path.join(root, f), to = path.join(wt, f);
    if (fs.existsSync(from) && !fs.existsSync(to)) fs.copyFileSync(from, to);
  }
}

// Runs fn(worktreePath) in a detached worktree of `repo.commit`, with linkLocal applied. Returns what fn returns.
export async function withScratch(repo, fn) {
  sweep();
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), PREFIX)));
  fs.writeFileSync(path.join(dir, OWNER), String(process.pid));
  const wt = path.join(dir, path.basename(repo.root) || 'repo');
  const entry = { root: repo.root, dir, wt };
  if (!live.size) { process.on('SIGINT', onSignal); process.on('SIGTERM', onSignal); }
  live.add(entry);
  try {
    retryOnLock(() => execFileSync('git', ['-C', repo.root, 'worktree', 'add', '--detach', '--quiet', wt, repo.commit], { stdio: ['ignore', 'ignore', 'pipe'] }));
    linkLocal(repo.root, wt, repo.files());
    return await fn(wt);
  } finally {
    live.delete(entry);
    remove(entry);
    if (!live.size) { process.off('SIGINT', onSignal); process.off('SIGTERM', onSignal); }
  }
}

// The environment for a command run on the learner's behalf: no colours, and nothing inherited from a test runner
// that learn-code itself may be running under (node --test changes how a nested node --test reports).
// Tools installed in the learner's checkout go first on PATH, the way the repo's own scripts see them: a virtualenv's
// `python3` and `pytest`, and the package manager's bin folder (a test runner the team has no global install of).
function cleanEnv(extra = {}, root = null) {
  const env = { ...process.env, CI: '1', FORCE_COLOR: '0', NO_COLOR: '1', ...extra };
  for (const k of ['NODE_TEST_CONTEXT', 'NODE_OPTIONS', 'PYTEST_CURRENT_TEST', 'PYTHONPATH'].filter((k) => !(k in extra))) delete env[k];
  const bins = root ? [...['.venv', 'venv'].map((v) => path.join(root, v, 'bin')).filter((b) => fs.existsSync(path.join(b, 'python'))).slice(0, 1),
    path.join(root, 'node_modules', '.bin')].filter((b) => fs.existsSync(b)) : [];
  if (bins.length) env.PATH = [...bins, env.PATH || ''].join(path.delimiter);
  return env;
}

// Runs argv (or a shell string) with a time limit, killing the whole process group on timeout.
// Resolves { code, signal, timedOut, output, seconds }; output interleaves stdout and stderr as they arrived.
export function runBounded(cmd, { cwd, env, root = null, timeoutSec = 300, maxOutput = 4 << 20 } = {}) {
  const [file, args, shell] = typeof cmd === 'string' ? ['/bin/sh', ['-c', cmd], true] : [cmd[0], cmd.slice(1), false];
  const started = Date.now();
  return new Promise((resolve) => {
    let output = '', timedOut = false;
    const child = spawn(file, args, { cwd, env: cleanEnv(env, root), detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let head = '';
    const take = (b) => {
      output += b.toString();
      if (!head && output.length > maxOutput) head = output.slice(0, maxOutput / 2) + '\n[output truncated]\n';
      if (head) output = output.slice(-maxOutput / 2);
    };
    child.stdout.on('data', take);
    child.stderr.on('data', take);
    const kill = () => { try { process.kill(-child.pid, 'SIGKILL'); } catch { /* already gone */ } };
    const timer = setTimeout(() => { timedOut = true; kill(); }, timeoutSec * 1000);
    const cleanup = () => kill();
    process.once('exit', cleanup);
    child.on('error', (e) => { clearTimeout(timer); process.off('exit', cleanup); resolve({ code: 127, signal: null, timedOut, output: `${shell ? 'sh' : file}: ${e.message}`, seconds: 0 }); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      kill(); // anything the command left running in its process group
      process.off('exit', cleanup);
      resolve({ code, signal, timedOut, output: head + output, seconds: Math.round((Date.now() - started) / 100) / 10 });
    });
  });
}
