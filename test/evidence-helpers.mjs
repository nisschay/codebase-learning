// Temp git repos for the evidence commands: several authors, real commit messages, and a folder name with spaces,
// since people's checkouts have them.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const BIN = path.resolve(import.meta.dirname, '..', 'packages', 'core', 'bin', 'learn-code.mjs');

// commits: [{ files: { path: text | null }, author = 'Ada', email = '<author>@example.com', message = 'change' }]
export function fixtureRepo(commits) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'learn code fixture-')));
  const dir = path.join(base, 'my repo');
  fs.mkdirSync(dir);
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const shas = [];
  let day = 1;
  for (const c of commits) shas.push(commit(c));
  function commit({ files, author = 'Ada', email = `${author.toLowerCase()}@example.com`, message = 'change' }) {
    for (const [f, text] of Object.entries(files)) {
      const p = path.join(dir, f);
      fs.mkdirSync(path.dirname(p), { recursive: true });
      if (text === null) fs.rmSync(p); else fs.writeFileSync(p, text);
    }
    git('add', '-A');
    const date = `2026-01-${String(day++).padStart(2, '0')}T12:00:00Z`;
    execFileSync('git', ['-C', dir, '-c', `user.name=${author}`, '-c', `user.email=${email}`, 'commit', '-qm', message], { env: { ...process.env, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date } });
    return git('rev-parse', 'HEAD');
  }
  return { dir, shas, git, commit: (c) => { const s = commit(c); shas.push(s); return s; }, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}

// Runs the CLI as a user would: not a TTY, from `cwd`, with HOME pointed somewhere harmless.
export function cli(args, { cwd, home, input, tmpdir } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, input, encoding: 'utf8', env: { ...process.env, ...(tmpdir ? { TMPDIR: tmpdir } : {}), ...(home ? { HOME: home, LEARN_CODE_HOME: path.join(home, '.learn-code') } : {}), GH_TOKEN: '', NO_COLOR: '1' }, timeout: 120000 });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

export const worktrees = (dir) => execFileSync('git', ['-C', dir, 'worktree', 'list', '--porcelain'], { encoding: 'utf8' }).split('\n').filter((l) => l.startsWith('worktree ')).length;
