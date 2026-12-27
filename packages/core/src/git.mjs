// Resolving what the user typed (a branch, tag, SHA or expression like HEAD~2) to one commit.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { UsageError } from './errors.mjs';

const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim();

// A value starting with "-" would be read by git as an option (for example --upload-pack=<command>).
export function assertRef(ref, what = 'ref') {
  if (typeof ref !== 'string' || !ref || ref.startsWith('-') || /[\0\n]/.test(ref)) throw new Error(`invalid ${what}: ${JSON.stringify(ref)}`);
  return ref;
}

// True for a plain branch or tag name, false for HEAD, a SHA expression (HEAD~1, main^2, @{u}) and the like.
function isPlainName(repo, ref) {
  if (ref === 'HEAD' || /[~^@:]/.test(ref)) return false;
  try { git(repo, 'check-ref-format', '--branch', ref); return true; } catch { return false; }
}

// Use the newer tip only when the two versions agree on history.
// Anything else is resolved locally, exactly as git would.
export function resolveCommit(repo, ref) {
  assertRef(ref);
  if (/^[0-9a-f]{40}$/i.test(ref)) {
    try {
      const commit = git(repo, 'rev-parse', '--verify', '--quiet', '--end-of-options', ref.toLowerCase() + '^{commit}');
      return commit === ref.toLowerCase() ? commit : null;
    } catch { return null; }
  }
  const plain = isPlainName(repo, ref);
  if (plain) {
    try { git(repo, 'fetch', '--quiet', 'origin', '--', ref); } catch { /* offline or local only */ }
    const tip = name => {
      try { return git(repo, 'rev-parse', '--verify', '--quiet', name + '^{commit}'); } catch { return null; }
    };
    const local = tip('refs/heads/' + ref), remote = tip('refs/remotes/origin/' + ref);
    if (local && remote && local !== remote) {
      let ancestor;
      try { ancestor = git(repo, 'merge-base', local, remote); } catch { /* unrelated or shallow */ }
      if (ancestor === local) return remote;
      if (ancestor === remote) return local;
      throw new UsageError(ref + ' and origin/' + ref + ' have different histories. Choose a commit SHA.');
    }
  }
  for (const r of plain ? ['origin/' + ref, ref] : [ref]) {
    try { return git(repo, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${r}^{commit}`); } catch { /* try the next */ }
  }
  return null;
}

// A checkout without git history. Unlike git archive, this includes export-ignore files.
export function checkoutFiles(repo, commit, dest, files) {
  fs.mkdirSync(dest, { recursive: true });
  if (files && !files.length) return;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-index-'));
  const options = { cwd: repo, env: { ...process.env, GIT_INDEX_FILE: path.join(tmp, 'index') } };
  try {
    execFileSync('git', ['read-tree', commit], options);
    execFileSync('git', ['checkout-index', '--prefix=' + path.resolve(dest) + path.sep, ...(files ? ['-z', '--stdin'] : ['--all'])],
      { ...options, input: files ? files.join('\0') + '\0' : undefined });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
