// Resolving what the user typed (a branch, tag, SHA or expression like HEAD~2) to one commit.
import { execFileSync } from 'node:child_process';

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

// A plain name is fetched and the remote's copy preferred, so a stale local branch never wins.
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
  if (plain) try { git(repo, 'fetch', '--quiet', 'origin', '--', ref); } catch { /* offline, or a local-only ref */ }
  for (const r of plain ? ['origin/' + ref, ref] : [ref]) {
    try { return git(repo, 'rev-parse', '--verify', '--quiet', '--end-of-options', `${r}^{commit}`); } catch { /* try the next */ }
  }
  return null;
}
