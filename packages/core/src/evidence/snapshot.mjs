// Freeze one local revision, including additions and deletions. No staging, stash, branch or
// user identity required. Like git stash, this writes objects to git's local object store.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Repo, run } from './repo.mjs';
import { UsageError } from '../errors.mjs';

export function snapshot(repo, working, include = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-index-'));
  const env = { ...process.env, GIT_INDEX_FILE: path.join(dir, 'index'), GIT_LITERAL_PATHSPECS: '1',
    GIT_AUTHOR_NAME: 'learn-code', GIT_COMMITTER_NAME: 'learn-code',
    GIT_AUTHOR_EMAIL: 'snapshot@localhost', GIT_COMMITTER_EMAIL: 'snapshot@localhost' };
  const git = (...args) => {
    const r = run('git', args, { env, cwd: repo.root });
    if (r.code !== 0) throw new UsageError(r.err.trim() || 'Could not capture this version.');
    return r.out.trim();
  };
  try {
    if (repo.git('ls-files', '-u')) throw new UsageError('Resolve conflicts before tracing this change.');
    git('read-tree', repo.git('write-tree'));
    if (working) {
      git('add', '-u', '--', '.');
      const omitted = git('ls-files', '--others', '--exclude-standard', '-z').split('\0').filter(f => f && !include.includes(f));
      if (omitted.length) console.error('Untracked files omitted (use --include for each new file): ' +
        omitted.slice(0, 10).map(f => JSON.stringify(f)).join(', ') + (omitted.length > 10 ? ' and more' : ''));
      for (const file of include) {
        if (!file || path.isAbsolute(file) || file.split('/').includes('..') ||
            !git('ls-files', '--others', '--exclude-standard', '-z', '--', file) ||
            !fs.lstatSync(path.join(repo.root, file)).isFile()) {
          throw new UsageError('--include needs one untracked, non-ignored file relative to the repository root');
        }
        git('add', '--', file);
      }
    }
    const tree = git('write-tree');
    const label = working ? 'working tree (tracked files' + (include.length ? ' plus ' + include.join(', ') : '') + ')' : 'staged changes';
    const commit = git('commit-tree', tree, '-p', repo.commit, '-m', 'Local learn-code snapshot');
    const frozen = new Repo(repo.root, commit, label + ' on ' + repo.short + ', tree ' + tree.slice(0, 12));
    frozen.snapshot = working ? 'Working snapshot' : 'Staged snapshot';
    return frozen;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
