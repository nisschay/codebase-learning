// `learn-code who`: the people to ask about some code.
// Ranked from git (who wrote those exact lines, or changed that file or folder, weighted by how recently) and, with
// GitHub, who reviewed the pull requests behind those commits. Someone with no commit anywhere in the repository for a
// year is shown but ranked down: they may have moved on. Bots are left out. Nothing here reads code.
import { parseArgs } from 'node:util';
import { openRepo, repoPath, parseLocation } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { lineHistory, prsFor } from './why.mjs';
import { isBot } from './history.mjs';
import { table, plural } from './md.mjs';

const WHO_USAGE = `usage: learn-code who <file>:<line>[-<end>] | <file> | <folder>/ ... [--repo .] [--ref HEAD] [--no-gh] [--top 5]
  Ranks the people who know that code: who wrote those lines (git log -L) or changed that file or folder, weighted
  by how recently, and who reviewed the pull requests behind those commits (GitHub). People with no commit in the
  repository for a year are ranked down, since they may have moved on.`;

const DAY = 864e5;
const HALF_LIFE = 365; // days: a commit from a year ago counts half as much as one today
const INACTIVE = 365; // days without a commit anywhere in the repo
const daysBetween = (a, b) => Math.max(0, (new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / DAY);

// Each target as { label, file?, start?, end?, path? }: a line range, a whole file, or a folder.
function parseTarget(repo, spec) {
  if (/:\d+(-\d+)?$/.test(spec)) {
    const loc = parseLocation(spec);
    const file = repoPath(repo, loc.file);
    return { label: `${file}:${loc.start}${loc.end > loc.start ? '-' + loc.end : ''}`, file, start: loc.start, end: loc.end };
  }
  const clean = spec.replace(/^\.\//, '').replace(/\/+$/, '');
  if (repo.has(clean)) return { label: clean, path: clean };
  if (clean === '' || clean === '.') return { label: 'the whole repository', path: '.' };
  if (repo.files().some((f) => f.startsWith(clean + '/'))) return { label: clean + '/', path: clean };
  throw new UsageError(`${spec} is not a file, folder or <file>:<line> in ${repo.ref} (${repo.short})`);
}

// Commits behind a target, newest first: [{ sha, author, date, subject, exact }]. `exact`: they touched those lines.
// A file or folder counts its newest MAX_COMMITS commits; with a one-year half-life, older ones add little. A target
// that hit the limit gets `capped`, and the report says so.
const MAX_COMMITS = 3000;
function commitsFor(repo, t) {
  if (t.file) return lineHistory(repo, t.file, t.start, t.end).map((c) => ({ sha: c.sha, author: c.author, date: c.date, subject: c.subject, exact: true }));
  const out = repo.gitOk('log', '--no-merges', '-n', String(MAX_COMMITS), '--format=%H%x1f%aN%x1f%as%x1f%s', repo.commit, '--', t.path) || '';
  const commits = out.split('\n').filter(Boolean).map((l) => { const [sha, author, date, subject] = l.split('\x1f'); return { sha, author: repo.person(author), date, subject, exact: false }; });
  if (commits.length === MAX_COMMITS) t.capped = true;
  return commits;
}

// The date of each person's latest commit anywhere in the repository, by git's mailmapped name.
function lastActive(repo) {
  return repo.memo('lastActive', () => {
    const last = new Map();
    for (const l of (repo.gitOk('log', '--no-merges', '-n', '30000', '--format=%aN%x1f%as', repo.commit) || '').split('\n')) {
      const [raw, date] = l.split('\x1f');
      const name = raw && repo.person(raw);
      if (name && !last.has(name)) last.set(name, date);
    }
    return last;
  });
}

// People ranked for the targets: [{ name, login, score, commits, exact, last, reviews: [#n], active, lastActive }].
function knowers(repo, targets, { useGh = true, maxPrs = 12 } = {}) {
  if (!useGh) repo.disableGh();
  const head = repo.date(), active = lastActive(repo);
  const people = new Map();
  const get = (name) => people.get(name) || people.set(name, { name, login: null, score: 0, commits: 0, exact: 0, last: null, sha: null, reviews: new Set() }).get(name);
  const all = [];
  for (const t of targets) for (const c of commitsFor(repo, t)) {
    if (isBot(c.author) || /\[bot\]|^bot$/i.test(c.author)) continue;
    all.push(c);
    const p = get(c.author);
    // Writing those exact lines counts double; every commit fades with age.
    p.score += (c.exact ? 2 : 1) * Math.pow(0.5, daysBetween(c.date, head) / HALF_LIFE);
    p.commits++;
    if (c.exact) p.exact++;
    if (!p.last || c.date > p.last) { p.last = c.date; p.sha = c.sha; }
  }
  // Reviewers of the newest pull requests behind those commits, and each author's GitHub login.
  const gh = repo.gh();
  if (gh && all.length) {
    // Each author's GitHub login, from their latest commit here (git names and logins rarely match).
    for (const p of [...people.values()].sort((a, b) => b.score - a.score).slice(0, 10)) {
      const login = gh.json(['api', `repos/${gh.repo}/commits/${p.sha}`, '--jq', '{login: .author.login, type: .author.type}']);
      if (login?.login && login.type !== 'Bot') p.login = login.login;
    }
    const recent = [...new Map(all.map((c) => [c.sha, c])).values()].sort((a, b) => b.date.localeCompare(a.date)).slice(0, maxPrs);
    for (const pr of prsFor(repo, recent).slice(0, maxPrs)) {
      // The REST API marks app accounts (review bots often have no [bot] in their login) with type Bot.
      const d = gh.json(['api', `repos/${gh.repo}/pulls/${pr.number}`, '--jq', '{login: .user.login, type: .user.type, merged: .merged_at}']);
      if (!d) continue;
      const human = (u) => u.login && u.type !== 'Bot' && !isBot(u.login);
      const authorName = recent.find((c) => pr.commits.includes(c.sha.slice(0, 10)))?.author;
      if (authorName && human(d)) get(authorName).login ??= d.login;
      const date = String(d.merged || head).slice(0, 10);
      const reviews = gh.lines(['api', `repos/${gh.repo}/pulls/${pr.number}/reviews`, '--paginate', '--jq', '.[] | {login: .user.login, type: .user.type}']) || [];
      for (const r of new Set(reviews.filter((u) => human(u) && u.login !== d.login).map((u) => u.login))) {
        // A reviewer is keyed by login; joined to a git name when one author already has that login.
        const known = [...people.values()].find((p) => p.login === r);
        const p = known || get('@' + r);
        p.login ??= r;
        p.reviews.add('#' + pr.number);
        p.score += 0.5 * Math.pow(0.5, daysBetween(date, head) / HALF_LIFE);
        if (!p.last || date > p.last) p.last = date;
      }
    }
  }
  return [...people.values()].map((p) => {
    const lastAny = active.get(p.name) || p.last;
    const idle = lastAny ? daysBetween(lastAny, head) : Infinity;
    const isActive = idle <= INACTIVE;
    return { ...p, reviews: [...p.reviews], lastActive: lastAny, active: isActive, score: p.score * (isActive ? 1 : 0.3) };
  }).filter((p) => p.commits || p.reviews.length).sort((a, b) => b.active - a.active || b.score - a.score || a.name.localeCompare(b.name));
}

// People still active who know the target; when nobody who wrote those lines is, the file's, then the folder's.
export function activeKnowers(repo, target, opts) {
  const wider = [target];
  if (target.file) wider.push({ label: target.file, path: target.file });
  const file = target.file || target.path;
  if (file && file.includes('/')) wider.push({ label: file.slice(0, file.lastIndexOf('/')) + '/', path: file.slice(0, file.lastIndexOf('/')) });
  for (const t of wider) {
    const people = knowers(repo, [t], opts).filter((x) => x.active);
    if (people.length) return people;
  }
  return [];
}

// One line saying why someone knows it, from the facts that ranked them.
function because(p) {
  const bits = [];
  if (p.exact) bits.push(`wrote ${plural(p.exact, 'commit')} on these lines`);
  else if (p.commits) bits.push(`${plural(p.commits, 'commit')} here`);
  if (p.reviews.length) bits.push(`reviewed ${p.reviews.slice(0, 4).join(', ')}`);
  if (p.last) bits.push(`last here ${p.last}`);
  return bits.join('; ');
}

const display = (p) => (p.name.startsWith('@') ? p.name : p.login ? `${p.name} (@${p.login})` : p.name);

function whoReport(repo, targets, { useGh = true, top = 5 } = {}) {
  const people = knowers(repo, targets, { useGh });
  const out = [`# Who to ask: ${targets.map((t) => t.label).join(', ')}`, '',
    `From git at ${repo.commit.slice(0, 10)} (\`${repo.ref}\`)${repo.gh() ? ' and the reviews of its pull requests on GitHub' : ''}. Recent work counts more than old work; writing the exact lines counts most.`, ''];
  if (repo.shallowWarning) out.push(repo.shallowWarning, '');
  if (!people.length) {
    out.push('Nobody found: no commit by a person touched this, at this ref.');
    return out.join('\n') + '\n';
  }
  const shown = people.slice(0, top);
  out.push(table(['person', 'why they know it', 'last commit anywhere'], shown.map((p) => [display(p), because(p), p.lastActive ? `${p.lastActive}${p.active ? '' : ' (over a year ago: may have moved on)'}` : '?'])), '');
  if (people.length > top) out.push(`(${people.length - top} more people with less here; --top ${people.length} lists them)`, '');
  for (const t of targets.filter((x) => x.capped)) out.push(`(${t.label}: counted its newest ${MAX_COMMITS} commits.)`, '');
  const first = shown.find((p) => p.active) || shown[0];
  if (!repo.shallowWarning) out.push(`Ask first: **${display(first)}**: ${because(first)}.`);
  if (!repo.gh()) out.push('', `GitHub was not checked: ${repo.ghWhy}. Reviewers are missing.`);
  return out.join('\n') + '\n';
}

// A link to the lines on the forge, when origin is GitHub; else the location as text.
export function lineLink(repo, at) {
  const url = repo.gitOk('remote', 'get-url', 'origin') || '';
  const m = /github\.com[:/]([^/]+\/[^/.]+?)(\.git)?$/.exec(url.trim());
  if (!m || !at) return null;
  const loc = /^(.+?):(\d+)(?:-(\d+))?$/.exec(at);
  return loc ? `https://github.com/${m[1]}/blob/${repo.commit}/${loc[1]}#L${loc[2]}${loc[3] ? '-L' + loc[3] : ''}` : `https://github.com/${m[1]}/blob/${repo.commit}/${at}`;
}

export async function whoCommand(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, strict: true, allowPositionals: true, options: {
      repo: { type: 'string' }, ref: { type: 'string' }, 'no-gh': { type: 'boolean' }, top: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  const v = o.values;
  if (v.help) return console.log(WHO_USAGE);
  const repo = openRepo(v.repo || '.', v.ref || 'HEAD');
  if (!o.positionals.length) throw new UsageError('name the code: learn-code who <file>:<line>[-<end>] | <file> | <folder>/');
  const top = v.top ? Number(v.top) : 5;
  if (!(top > 0)) throw new UsageError('--top must be a positive number');
  process.stdout.write(whoReport(repo, o.positionals.map((s) => parseTarget(repo, s)), { useGh: !v['no-gh'], top }));
}
