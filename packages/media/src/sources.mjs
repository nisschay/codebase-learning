// What a video can be about besides a codebase snapshot. Each source lays out a folder Claude reads, where every
// top-level folder is one version of the code (a commit), plus a guide file saying what is where.
//   pr        a pull request and its stack:   base/  pr-N/  repo/  PRS.md  diffs/
//   changes   what changed between two points: base/  head/  repo/  CHANGES.md  diffs/
// A source returns { kind, dir, trees, parents, tags, top, label, slug, question, intro, vars }; trees map a folder to a
// commit; parents say what each folder is compared with to highlight added lines.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { resolveCommit, assertRef } from 'learn-code/git';

const run = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 256 << 20, ...opts }).trim();
const gitIn = (repo) => (...a) => run('git', ['-C', repo, ...a]);
const short = (sha) => sha.slice(0, 10);
const day = (repo, sha) => gitIn(repo)('show', '-s', '--format=%ad', '--date=short', sha);
const TRUNK = ['main', 'master', 'release', 'develop', 'staging'];

// The files of one commit (all, or only `files`) into dir/sub.
function extract(repo, commit, dest, files) {
  fs.mkdirSync(dest, { recursive: true });
  if (files && !files.length) return;
  const tar = execFileSync('git', ['-C', repo, 'archive', commit, ...(files ? ['--', ...files] : [])], { maxBuffer: 1 << 30 });
  execFileSync('tar', ['-x', '-C', dest], { input: tar });
}
const changed = (repo, from, to, filter, paths = []) => gitIn(repo)('diff', '--name-only', `--diff-filter=${filter}`, from, to, '--', ...paths).split('\n').filter(Boolean);
const stat = (repo, from, to, paths = []) => execFileSync('git', ['-C', repo, 'diff', '--stat=120', from, to, '--', ...paths], { encoding: 'utf8', maxBuffer: 64 << 20 }).replace(/\n$/, '');
// Build a workspace once; it is keyed by the commits it shows, so a cached one is always right.
function workspace(dir, guide, build) {
  if (!fs.existsSync(path.join(dir, guide))) { fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); build(); }
  return dir;
}
const prView = (repo, n, fields = 'number,title,state,author,createdAt,mergedAt,baseRefName,headRefName,headRefOid,additions,deletions,url,body') => {
  try { return JSON.parse(run('gh', ['pr', 'view', String(n), '--json', fields], { cwd: repo })); } catch { return null; }
};
const prNumbers = (subject) => [...subject.matchAll(/(?:\(#|pull request #)(\d+)/g)].map((m) => +m[1]);
const clip = (s, n) => (s.length > n ? s.slice(0, n) + '\n\n(cut here)' : s);

// ---------- pull requests ----------
// Your recent PRs, grouped into stacks (a PR whose base is another PR's branch).
export function myRecentPrs(repo, days = 14) {
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const prs = JSON.parse(run('gh', ['pr', 'list', '--author', '@me', '--state', 'all', '--limit', '60', '--search', `created:>=${since}`,
    '--json', 'number,title,state,createdAt,baseRefName,headRefName,additions,deletions'], { cwd: repo }));
  const byHead = new Map(prs.map((p) => [p.headRefName, p]));
  const stacks = [];
  for (const p of prs) {
    if (byHead.has(p.baseRefName) && !TRUNK.includes(p.baseRefName)) continue; // not the bottom of a stack
    const chain = [p];
    for (let up; (up = prs.find((q) => q.baseRefName === chain.at(-1).headRefName)); ) chain.push(up);
    stacks.push(chain);
  }
  return stacks.sort((a, b) => b.length - a.length || b[0].createdAt.localeCompare(a[0].createdAt));
}

// The stack a PR is in, bottom first: down through bases that are other PRs' branches, then up through PRs based on it.
export function stackOf(repo, number) {
  // A branch name can be reused: of the PRs on it, newest first, an open or merged one beats one closed unmerged.
  const find = (q) => {
    const prs = JSON.parse(run('gh', ['pr', 'list', '--state', 'all', '--limit', '5', ...q, '--json', 'number,state'], { cwd: repo }));
    return prs.find((p) => p.state !== 'CLOSED') || prs[0];
  };
  const trunk = new Set([...TRUNK, run('gh', ['repo', 'view', '--json', 'defaultBranchRef', '--jq', '.defaultBranchRef.name'], { cwd: repo })]);
  const chain = [prView(repo, number)];
  if (!chain[0]) throw new Error(`can't read pull request #${number}`);
  for (let below; chain.length < 12 && !trunk.has(chain[0].baseRefName) && (below = find(['--head', chain[0].baseRefName])); ) chain.unshift(prView(repo, below.number));
  for (let above; chain.length < 12 && (above = find(['--base', chain.at(-1).headRefName])); ) chain.push(prView(repo, above.number));
  return chain;
}

// Lay out a stack in `dir` (base/, pr-N/, diffs/, PRS.md); repo/ is added by the caller's choice of top.
function layoutStack(repo, chain, dir) {
  const git = gitIn(repo);
  const resolves = (ref) => { try { git('rev-parse', '--verify', '--quiet', `${ref}^{commit}`); return true; } catch { return false; } };
  // Fetched only when missing, so a stack already seen works offline and makes no network call.
  for (const p of chain) if (!resolves(p.headRefOid)) git('fetch', '--quiet', 'origin', `pull/${p.number}/head`);
  const b = chain[0].baseRefName;
  if (!resolves(`origin/${b}`) && !resolves(b)) {
    try { git('fetch', '--quiet', 'origin', b); } catch { throw new Error(`can't find the base branch ${b} here or on origin`); }
  }
  const baseRef = resolves(`origin/${b}`) ? `origin/${b}` : b;
  const heads = chain.map((p) => p.headRefOid);
  // Like GitHub's own diff: each PR is compared with where it branched off the one below it.
  const base = git('merge-base', baseRef, heads[0]);
  const parents = heads.map((h, i) => (i === 0 ? base : git('merge-base', heads[i - 1], h)));
  const top = heads.at(-1);
  const trees = { base, repo: top }, treeParents = {}, tags = { base: 'before', repo: 'unchanged' };
  chain.forEach((p, i) => { trees['pr-' + p.number] = heads[i]; treeParents['pr-' + p.number] = parents[i]; tags['pr-' + p.number] = '#' + p.number; });
  const build = () => {
    extract(repo, top, path.join(dir, 'repo'));
    extract(repo, base, path.join(dir, 'base'), changed(repo, base, top, 'MD'));
    fs.mkdirSync(path.join(dir, 'diffs'), { recursive: true });
    const md = [`# Pull request stack (${chain.length} PR${chain.length > 1 ? 's' : ''}, bottom first)\n`,
      `Before the stack: commit ${short(base)} on \`${chain[0].baseRefName}\`. Folder \`base/\` holds the files the stack changes, as they were then.\n`];
    chain.forEach((p, i) => {
      const id = 'pr-' + p.number;
      extract(repo, heads[i], path.join(dir, id), changed(repo, parents[i], heads[i], 'AMR'));
      fs.writeFileSync(path.join(dir, 'diffs', id + '.diff'), git('diff', '--no-color', parents[i], heads[i]) + '\n');
      md.push(`## #${p.number} ${p.title}\n`,
        `- ${p.state.toLowerCase()}, by ${p.author.login}, opened ${p.createdAt.slice(0, 10)}; \`${p.baseRefName}\` <- \`${p.headRefName}\`; +${p.additions} -${p.deletions}`,
        `- Folder \`${id}/\` holds the files it changes at its head; its own diff is \`diffs/${id}.diff\`.`,
        i > 0 ? `- Builds on #${chain[i - 1].number}.` : '', '\nChanged files:\n```\n' + stat(repo, parents[i], heads[i]) + '\n```\n',
        '### Description\n\n' + (p.body || '(none)').replace(/\r/g, '') + '\n');
    });
    fs.writeFileSync(path.join(dir, 'PRS.md'), md.filter((l) => l !== '').join('\n'));
  };
  return { trees, parents: treeParents, tags, top, base, build };
}

export function prSource(repo, chain, cacheDir) {
  const dir = path.join(cacheDir, `pr-${chain.map((p) => p.number).join('-')}-${chain.at(-1).headRefOid.slice(0, 10)}`);
  const s = layoutStack(repo, chain, dir);
  workspace(dir, 'PRS.md', s.build);
  const n = chain.length, list = chain.map((p) => '#' + p.number);
  return {
    kind: 'pr', dir, trees: s.trees, parents: s.parents, tags: s.tags, top: s.top,
    label: 'pull request' + (n > 1 ? 's ' : ' ') + list.join(' → '), slug: ['pr', ...chain.map((p) => p.number)].join('-'),
    question: n > 1 ? `What does this stack of ${n} pull requests change, why, and how do the pieces work together?` : 'What does this pull request change, why, and how does it work?',
    style: 'Pull request walkthrough', intro: 'pr-intro.md',
    vars: { stack: chain.map((p) => `#${p.number} ${p.title}`).join(', then '), base: chain[0].baseRefName },
    prs: chain.map((p) => ({ number: p.number, title: p.title, url: p.url, state: p.state, branch: p.headRefName })),
  };
}

// ---------- what changed between two points ----------
// `spec` is "7d" (the last 7 days of `ref`), "<from>..<to>", or "<from>" (up to `ref`).
export function changesSource(repo, ref, spec, cacheDir) {
  const git = gitIn(repo);
  const tip = resolveCommit(repo, ref);
  if (!tip) throw new Error(`can't resolve ${ref}`);
  let from, to = tip, span;
  if (/^\d+d$/.test(spec)) {
    from = git('rev-list', '-1', '--first-parent', `--before=${parseInt(spec)} days ago`, tip);
    span = `the last ${parseInt(spec)} days of ${ref}`;
  } else {
    const [a, b] = spec.split('..').map((x, i) => x && assertRef(x, i ? 'end of --changes' : 'start of --changes'));
    from = resolveCommit(repo, a);
    if (b) to = resolveCommit(repo, b);
    if (!from || !to) throw new Error(`can't resolve ${spec}`);
    span = `${a} to ${b || ref}`;
  }
  if (!from || from === to) throw new Error(`nothing changed in ${spec}`);
  const dir = path.join(cacheDir, `changes-${short(from)}-${short(to)}`);
  const steps = git('log', '--first-parent', '--format=%H%x09%ad%x09%an%x09%s', '--date=short', `${from}..${to}`).split('\n').filter(Boolean).map((l) => {
    const [sha, date, author, subject] = l.split('\t');
    return { sha, date, author, subject };
  });
  workspace(dir, 'CHANGES.md', () => {
    extract(repo, to, path.join(dir, 'repo'));
    extract(repo, to, path.join(dir, 'head'), changed(repo, from, to, 'AMR'));
    extract(repo, from, path.join(dir, 'base'), changed(repo, from, to, 'MD'));
    fs.mkdirSync(path.join(dir, 'diffs'), { recursive: true });
    const md = [`# What changed: ${span}\n`, `From commit ${short(from)} (${day(repo, from)}) to ${short(to)} (${day(repo, to)}), ${steps.length} change${steps.length === 1 ? '' : 's'} landed, oldest first.\n`,
      'Overall:\n```\n' + stat(repo, from, to) + '\n```\n'];
    const seen = new Set();
    for (const st of [...steps].reverse()) {
      const file = `${st.date}-${st.sha.slice(0, 7)}.diff`;
      fs.writeFileSync(path.join(dir, 'diffs', file), git('diff', '--no-color', st.sha + '^1', st.sha) + '\n');
      md.push(`## ${st.date} ${st.subject}\n`, `- ${st.author}, commit ${st.sha.slice(0, 10)}; diff in \`diffs/${file}\``);
      for (const n of prNumbers(st.subject)) {
        if (seen.has(n) || seen.size >= 40) continue;
        seen.add(n);
        const p = prView(repo, n, 'number,title,body,author');
        if (p) md.push(`- Pull request #${n} "${p.title}" by ${p.author.login}:\n\n${clip((p.body || '(no description)').replace(/\r/g, ''), 2500)}\n`);
      }
      md.push('');
    }
    fs.writeFileSync(path.join(dir, 'CHANGES.md'), md.join('\n'));
  });
  return {
    kind: 'changes', dir, trees: { base: from, head: to, repo: to }, parents: { head: from }, tags: { base: 'before', head: 'now', repo: 'unchanged' }, top: to,
    label: `changes ${day(repo, from)} → ${day(repo, to)}`, slug: `changes-${short(from).slice(0, 7)}-${short(to).slice(0, 7)}`,
    question: `What changed in ${span}, and what does each change mean for the people who use or work on this code?`,
    style: 'What changed', intro: 'changes-intro.md', vars: { span, count: String(steps.length) },
  };
}
