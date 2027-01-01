// A git repository seen at one commit. Every command reads the repository through this, so what it prints is about
// the committed files at a known SHA, never the working tree. Only the scratch worktrees touch files on disk.
import { execFileSync, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveCommit } from '../git.mjs';
import { expandHome } from '../paths.mjs';
import { UsageError } from '../errors.mjs';

const BIG = 1 << 30;

// Folders and files that are never "the code": dependencies, build output, generated and binary files.
export const NOISE = /(^|\/)(node_modules|vendor|third_party|dist|build|out|coverage|\.venv|venv|env|site-packages|__pycache__|\.git|\.next|\.nuxt|target|bower_components|\.idea|\.vscode|\.gradle|Pods|DerivedData|xcuserdata|\.dart_tool|\.expo|\.svelte-kit|\.turbo)\/|\.min\.(js|css)$|(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|uv\.lock|Pipfile\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock)$|\.(png|jpe?g|gif|webp|ico|svg|pdf|ttf|otf|woff2?|eot|mp[34]|wav|mov|zip|gz|tgz|jar|pem|crt|key|lock|map|pyc|so|dylib|db|sqlite3?)$/i;

// The ways a pathspec leaves noise out of git grep and git log.
export const NOISE_PATHSPECS = ['node_modules', 'vendor', 'dist', 'build', '.venv', 'venv', 'site-packages', '__pycache__', 'coverage']
  .map((d) => `:(exclude,glob)**/${d}/**`).concat([':(exclude,glob)**/*.min.js', ':(exclude,glob)**/*lock.json', ':(exclude,glob)**/*.lock']);

export function run(cmd, args, { cwd, input, timeout = 0, env } = {}) {
  const r = spawnSync(cmd, args, { cwd, input, timeout, env, encoding: 'utf8', maxBuffer: BIG });
  return { code: r.status, out: r.stdout || '', err: r.stderr || (r.error ? String(r.error.message) : ''), error: r.error };
}

const hasCommand = (cmd) => !run(cmd, ['--version'], { timeout: 15000 }).error;

export class Repo {
  constructor(root, commit, ref) {
    Object.assign(this, { root, commit, ref, short: commit.slice(0, 10) });
    this._cache = new Map();
  }

  get shallowWarning() {
    return this.memo('shallow', () => this.git('rev-parse', '--is-shallow-repository') === 'true'
      ? 'Shallow clone. Earlier history is missing and authorship may be incomplete. Use git fetch --unshallow for full history.' : '');
  }

  // Throws with git's own message; use gitOk when failure is an answer.
  git(...args) {
    try { return execFileSync('git', ['-C', this.root, ...args], { encoding: 'utf8', maxBuffer: BIG, stdio: ['ignore', 'pipe', 'pipe'] }).replace(/\n$/, ''); } catch (e) {
      throw new Error(`git ${args.join(' ')}: ${(e.stderr || e.message).toString().trim()}`);
    }
  }

  gitOk(...args) {
    try { return this.git(...args); } catch { return null; }
  }

  memo(key, make) {
    if (!this._cache.has(key)) this._cache.set(key, make());
    return this._cache.get(key);
  }

  // Compare trees without following renames, so a moved receipt also needs review.
  changedFilesSince(commit) {
    if (!/^[a-f0-9]{40}$/.test(commit)) return null;
    const diff = this.gitOk('diff', '--no-ext-diff', '--no-textconv', '--no-renames', '--name-only', '-z', commit, this.commit, '--');
    return diff === null ? null : new Set(diff.split('\0').filter(Boolean));
  }

  // Every path in the commit, in git's order.
  files() {
    return this.memo('files', () => this.git('ls-tree', '-r', '-z', '--name-only', this.commit).split('\0').filter(Boolean));
  }

  fileSet() {
    return this.memo('fileSet', () => new Set(this.files()));
  }

  has(file) {
    return this.fileSet().has(file);
  }

  // One file's text at the commit, or null when it is not there or is binary.
  read(file) {
    return this.readMany([file]).get(file) ?? null;
  }

  // Many files at once through one `git cat-file --batch`, cached. Paths with a newline cannot be asked for and are skipped.
  readMany(files) {
    const cache = this.memo('blobs', () => new Map());
    const want = [...new Set(files)].filter((f) => !cache.has(f) && !f.includes('\n'));
    for (let i = 0; i < want.length; i += 2000) {
      const chunk = want.slice(i, i + 2000);
      const out = execFileSync('git', ['-C', this.root, 'cat-file', '--batch'], { input: chunk.map((f) => `${this.commit}:${f}`).join('\n') + '\n', maxBuffer: BIG });
      let at = 0;
      for (const f of chunk) {
        const nl = out.indexOf(10, at);
        const header = out.subarray(at, nl).toString();
        at = nl + 1;
        const m = header.match(/^[0-9a-f]+ (\w+) (\d+)$/);
        if (!m) { cache.set(f, null); continue; }
        const body = out.subarray(at, at + +m[2]);
        at += +m[2] + 1;
        cache.set(f, m[1] === 'blob' && !body.subarray(0, 8000).includes(0) ? body.toString('utf8') : null);
      }
    }
    return new Map(files.map((f) => [f, cache.get(f) ?? null]));
  }

  // git grep at the commit. Returns [{ file, line, text }]; no match is an empty list, not an error.
  grep(patterns, { pathspecs = ['.'], fixed = false, word = false, ignoreCase = false, files = false } = {}) {
    const args = ['grep', '-z', '-I', '--no-color', files ? '-l' : '-n', fixed ? '-F' : '-E'];
    if (word) args.push('-w');
    if (ignoreCase) args.push('-i');
    for (const p of patterns) args.push('-e', p);
    args.push(this.commit, '--', ...pathspecs, ...NOISE_PATHSPECS);
    const r = run('git', ['-C', this.root, ...args]);
    if (r.code === 1) return [];
    if (r.code !== 0) throw new Error(`git grep: ${r.err.trim()}`);
    const prefix = this.commit + ':';
    if (files) return r.out.split('\0').filter(Boolean).map((f) => ({ file: f.startsWith(prefix) ? f.slice(prefix.length) : f }));
    const hits = [];
    for (const rec of r.out.split('\n')) {
      if (!rec) continue;
      const [f, line, ...rest] = rec.split('\0');
      hits.push({ file: f.startsWith(prefix) ? f.slice(prefix.length) : f, line: +line, text: rest.join('\0') });
    }
    return hits;
  }

  date() {
    return this.memo('date', () => this.git('show', '-s', '--format=%cs', this.commit));
  }

  // The first commit identifies a repository across clones and folder names.
  identity() {
    return this.memo('identity', () => {
      const roots = (this.gitOk('rev-list', '--max-parents=0', this.commit) || '').split('\n').filter(Boolean).sort();
      return (roots[0] || this.commit).slice(0, 12);
    });
  }

  // One name per person. Git keeps whatever name each machine was set up with, so one person can appear as
  // "khuseel agarwal" and "KhuseelAgarwal", or under two names with one email. Names are joined when they share an
  // email (one used by at most a few names, so a shared bot or team address joins nobody) or are the same
  // ignoring case, spaces and punctuation; each person is shown by the spelling on most of their commits.
  person(name) {
    const canon = this.memo('people', () => {
      const parent = new Map(), count = new Map(), byEmail = new Map();
      const find = (x) => { while (parent.get(x) !== x) x = parent.get(x); return x; };
      const add = (x) => { if (!parent.has(x)) parent.set(x, x); };
      const join = (a, b) => { add(a); add(b); const ra = find(a), rb = find(b); if (ra !== rb) parent.set(rb, ra); };
      for (const l of (this.gitOk('log', '-n', '30000', '--format=%aN%x1f%aE', this.commit) || '').split('\n')) {
        const [n, e] = l.split('\x1f');
        if (!n) continue;
        count.set(n, (count.get(n) || 0) + 1);
        join(n, 'key:' + (n.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '') || n));
        if (e) (byEmail.get(e.toLowerCase()) || byEmail.set(e.toLowerCase(), new Set()).get(e.toLowerCase())).add(n);
      }
      for (const names of byEmail.values()) if (names.size <= 3) { const [first, ...rest] = names; for (const n of rest) join(first, n); }
      const best = new Map();
      for (const [n, c] of count) { const r = find(n); if (!best.has(r) || c > count.get(best.get(r))) best.set(r, n); }
      return new Map([...count.keys()].map((n) => [n, best.get(find(n))]));
    });
    return canon.get(name) || name;
  }

  learner() {
    return this.memo('learner', () => this.gitOk('config', 'user.name') || process.env.USER || 'unknown');
  }

  // GitHub access through gh, or null with the reason in `ghWhy`. Checked once.
  gh() {
    return this.memo('gh', () => {
      const url = this.gitOk('remote', 'get-url', 'origin');
      if (!url) return this.ghFail('the repository has no origin remote');
      if (!/github\.com[:/]/.test(url)) return this.ghFail('origin is not on GitHub');
      if (!hasCommand('gh')) return this.ghFail('the gh command is not installed');
      const r = run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner'], { cwd: this.root, timeout: 30000 });
      if (r.code !== 0) return this.ghFail(`gh can't read the repository (${(r.err || '').trim().split('\n')[0] || 'no reason given'})`);
      const nwo = r.out.trim();
      return {
        repo: nwo,
        json: (args, timeout = 60000) => {
          const x = run('gh', args, { cwd: this.root, timeout });
          if (x.code !== 0) return null;
          try { return JSON.parse(x.out); } catch { return null; }
        },
        // `gh api --paginate` prints one JSON array per page; --jq '.[]' with -c gives one object per line.
        lines: (args, timeout = 60000) => {
          const x = run('gh', args, { cwd: this.root, timeout });
          if (x.code !== 0) return null;
          return x.out.split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
        },
      };
    });
  }

  disableGh() {
    this._cache.set('gh', this.ghFail('skipped (--no-gh)'));
  }

  ghFail(why) {
    this.ghWhy = why;
    return null;
  }
}

// Keep copyable commands pointed at the same checkout, including paths with spaces or quotes.
export function repoOption(repo) {
  return repo.root === process.cwd() ? '' : " --repo '" + repo.root.replaceAll("'", "'\\''") + "'";
}

// --repo (default: the current folder) and --ref (default HEAD) to one commit.
export function openRepo(dir = '.', ref = 'HEAD') {
  const abs = expandHome(dir);
  if (!fs.existsSync(abs)) throw new UsageError(`no such folder: ${dir}`);
  const r = run('git', ['-C', abs, 'rev-parse', '--show-toplevel']);
  if (r.code !== 0) throw new UsageError(`${dir} is not inside a git repository`);
  const root = r.out.trim();
  let commit;
  try { commit = resolveCommit(root, ref); } catch (e) { throw new UsageError(e.message); }
  if (!commit) throw new UsageError(`unknown ref: ${ref}`);
  return new Repo(root, commit, ref);
}

// A path the user typed, as a path inside the repo: repo-relative if it exists like that, else relative to the cwd.
// `--cwd`: a folder in the repository at its commit, relative to the root ('' for the root itself).
export function repoFolder(repo, typed = '') {
  let f = path.posix.normalize(typed.replace(/\\/g, '/') || '.').replace(/\/+$/, '');
  if (f === '.') f = '';
  if (f === '..' || f.startsWith('../') || f.startsWith('/')) throw new UsageError(`--cwd ${typed} is outside the repository; give a folder relative to its root`);
  if (f && !repo.files().some((x) => x.startsWith(f + '/'))) throw new UsageError(`--cwd ${typed} is not a folder in the repository at ${repo.short}`);
  return f;
}

export function repoPath(repo, typed) {
  const clean = typed.replace(/^\.\//, '');
  if (repo.has(clean)) return clean;
  const rel = path.relative(repo.root, path.resolve(typed)).split(path.sep).join('/');
  if (!rel.startsWith('..') && repo.has(rel)) return rel;
  const real = path.relative(fs.realpathSync(repo.root), path.resolve(typed)).split(path.sep).join('/');
  if (!real.startsWith('..') && repo.has(real)) return real;
  throw new UsageError(`${typed} is not a file in ${repo.ref} (${repo.short}) of ${repo.root}`);
}

// "<file>:<line>" or "<file>:<start>-<end>". The last colon splits, so paths with colons or spaces work.
export function parseLocation(spec) {
  const m = /^(.+):(\d+)(?:-(\d+))?$/.exec(spec || '');
  if (!m) throw new UsageError(`expected <file>:<line> or <file>:<start>-<end>, got ${JSON.stringify(spec)}`);
  const start = +m[2], end = m[3] ? +m[3] : start;
  if (start < 1 || end < start) throw new UsageError(`bad line range in ${spec}`);
  return { file: m[1], start, end };
}

export const sha256 = (text) => crypto.createHash('sha256').update(text).digest('hex');

// The text of lines start..end, trailing spaces dropped, so a reformat of whitespace alone is not a change.
// How many lines a file has: a final newline ends the last line, it does not start another.
export const lineCount = (text) => text.split('\n').length - (text.endsWith('\n') ? 1 : 0);

export function linesOf(text, start, end) {
  return text.split('\n').slice(start - 1, end).map((l) => l.replace(/\s+$/, '')).join('\n');
}

// Where an anchored range is now: same place, moved (identical lines found once elsewhere), changed, or gone.
export function locate(text, anchor) {
  if (text === null) return { status: 'gone' };
  const lines = text.split('\n').map((l) => l.replace(/\s+$/, ''));
  const n = anchor.end - anchor.start + 1;
  if (sha256(lines.slice(anchor.start - 1, anchor.end).join('\n')) === anchor.hash) return { status: 'same', start: anchor.start, end: anchor.end };
  const found = [];
  for (let i = 0; i + n <= lines.length && found.length < 2; i++) if (sha256(lines.slice(i, i + n).join('\n')) === anchor.hash) found.push(i + 1);
  if (found.length === 1) return { status: 'moved', start: found[0], end: found[0] + n - 1 };
  return { status: 'changed' };
}
