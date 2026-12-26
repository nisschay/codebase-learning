// Who changed what and how often, from git log at the commit. Authors are git's mailmapped names (%aN), with one
// name per person (repo.person).
import { NOISE, NOISE_PATHSPECS } from './repo.mjs';

// [{ sha, author, date, files }] newest first. `since` is a date (YYYY-MM-DD) or null for all history.
export function commitsWithFiles(repo, { since = null, max = 5000, paths = ['.'] } = {}) {
  const args = ['log', '--no-merges', '--no-renames', '--format=%x1e%H%x1f%aN%x1f%as', '--name-only', '-n', String(max)];
  if (since) args.push(`--since=${since}`);
  const out = repo.gitOk(...args, repo.commit, '--', ...paths, ...NOISE_PATHSPECS) || '';
  return out.split('\x1e').filter((r) => r.trim()).map((rec) => {
    const [head, ...rest] = rec.split('\n');
    const [sha, author, date] = head.split('\x1f');
    return { sha, author: repo.person(author), date, files: rest.filter(Boolean) };
  });
}

export function yearBefore(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCFullYear(d.getUTCFullYear() - 1);
  return d.toISOString().slice(0, 10);
}

// The folder where the code fans out: descend while one folder holds at least 80% of the source files, so a repo
// whose code all lives in server/ is split into server/chat, server/payments, ...
export function projectPrefix(files) {
  let prefix = '';
  for (;;) {
    const under = files.filter((f) => f.startsWith(prefix));
    const counts = new Map();
    for (const f of under) {
      const rest = f.slice(prefix.length);
      if (rest.includes('/')) counts.set(rest.split('/')[0], (counts.get(rest.split('/')[0]) || 0) + 1);
    }
    const [top, n] = [...counts].sort((a, b) => b[1] - a[1])[0] || [];
    if (!top || n < 0.8 * under.length || under.length < 10) return prefix;
    prefix += top + '/';
  }
}

export function areaOf(file, prefix) {
  if (!file.startsWith(prefix)) return file.includes('/') ? file.split('/')[0] + '/' : '(top-level files)';
  const rest = file.slice(prefix.length);
  return rest.includes('/') ? prefix + rest.split('/')[0] + '/' : prefix ? prefix + '(files here)' : '(top-level files)';
}

// Per area: commits, authors by commit count, last change.
export function ownership(commits, prefix, area = (f) => areaOf(f, prefix)) {
  const areas = new Map();
  for (const c of commits) {
    const touched = new Set(c.files.filter((f) => !NOISE.test(f)).map(area));
    for (const a of touched) {
      const e = areas.get(a) || areas.set(a, { area: a, commits: 0, authors: new Map(), last: null }).get(a);
      e.commits++;
      e.authors.set(c.author, (e.authors.get(c.author) || 0) + 1);
      if (!e.last || c.date > e.last.date) e.last = { date: c.date, author: c.author };
    }
  }
  return areas;
}

export const topAuthors = (authors, n = 3) => [...authors].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, n);

const BOT = /\[bot\]$|^(github-actions|dependabot|renovate|copilot|copilot-pull-request-reviewer|coderabbitai|claude)$/i;
export const isBot = (login) => !login || BOT.test(login);
