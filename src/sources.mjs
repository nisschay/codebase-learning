// What a video can be about besides a codebase snapshot. Each source lays out a folder Claude reads, where every
// top-level folder is one version of the code (a commit) or a folder of notes, plus a guide file saying what is where.
//   pr        a pull request and its stack:   base/  pr-N/  repo/  PRS.md  diffs/
//   changes   what changed between two points: base/  head/  repo/  CHANGES.md  diffs/
//   history   how one file or folder got here: at-<sha>/ (key versions)  repo/  HISTORY.md  diffs/
//   incident  notes, the code then, the fix:  notes/  repo/  (+ base/ fix/ when the fix is known)  INCIDENT.md
// A source returns { kind, dir, trees, parents, tags, top, label, slug, question, intro, vars }; trees map a folder to a
// commit (or 'dir:' + a path for notes); parents say what each folder is compared with to highlight added lines.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { resolveCommit, assertRef } from './git.mjs';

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
  const find = (q) => JSON.parse(run('gh', ['pr', 'list', '--state', 'all', '--limit', '5', ...q, '--json', 'number'], { cwd: repo }))[0];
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
  for (const p of chain) git('fetch', '--quiet', 'origin', `pull/${p.number}/head`);
  try { git('fetch', '--quiet', 'origin', chain[0].baseRefName); } catch { /* offline, or a local-only branch */ }
  const heads = chain.map((p) => p.headRefOid);
  // Like GitHub's own diff: each PR is compared with where it branched off the one below it.
  const base = git('merge-base', `origin/${chain[0].baseRefName}`, heads[0]);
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

// ---------- how one file or folder got this way ----------
export function historySource(repo, ref, target, cacheDir) {
  const git = gitIn(repo);
  const tip = resolveCommit(repo, ref);
  if (!tip) throw new Error(`can't resolve ${ref}`);
  const rel = target.replace(/^\/+|\/+$/g, '');
  try { git('cat-file', '-e', `${tip}:${rel}`); } catch { throw new Error(`${rel} does not exist at ${ref}`); }
  const isFile = git('cat-file', '-t', `${tip}:${rel}`) === 'blob';
  // Every commit that touched it, newest first, with its size of change (renames followed for a single file).
  const log = git('log', ...(isFile ? ['--follow'] : []), '--format=@@%H%x09%ad%x09%an%x09%s', '--date=short', '--numstat', tip, '--', rel);
  const commits = log.split('@@').filter(Boolean).map((block) => {
    const [head, ...rest] = block.trim().split('\n');
    const [sha, date, author, subject] = head.split('\t');
    const size = rest.filter(Boolean).reduce((n, l) => n + (parseInt(l) || 0) + (parseInt(l.split('\t')[1]) || 0), 0);
    return { sha, date, author, subject, size };
  });
  if (!commits.length) throw new Error(`no history for ${rel}`);
  // Key versions: the first, the biggest changes, and today's; at most six.
  const oldest = commits.at(-1), biggest = [...commits].sort((a, b) => b.size - a.size).slice(0, 6);
  const keys = [...new Map([oldest, ...biggest, commits[0]].map((c) => [c.sha, c])).values()].sort((a, b) => a.date.localeCompare(b.date)).slice(-6);
  if (!keys.includes(oldest)) keys[0] = oldest;
  const dir = path.join(cacheDir, `history-${rel.replace(/[^a-z0-9]+/gi, '-').slice(-40)}-${short(tip)}`);
  const trees = { repo: tip }, parents = {}, tags = { repo: 'today' };
  for (const c of keys) {
    const id = 'at-' + c.sha.slice(0, 7);
    trees[id] = c.sha;
    tags[id] = c.date;
    try { parents[id] = git('rev-parse', c.sha + '^'); } catch { /* a root commit has no parent */ }
  }
  workspace(dir, 'HISTORY.md', () => {
    extract(repo, tip, path.join(dir, 'repo'));
    fs.mkdirSync(path.join(dir, 'diffs'), { recursive: true });
    const md = [`# History of \`${rel}\`\n`, `${commits.length} commits touched it, from ${oldest.date} to ${commits[0].date}. Today's whole repository is in \`repo/\`.\n`,
      '## Key versions\n', 'Each folder holds the code as it was right after that commit (its lines that commit added are highlighted when shown):\n'];
    for (const c of keys) {
      const id = 'at-' + c.sha.slice(0, 7);
      // A renamed file is extracted under whatever name it had then.
      const then = git('ls-tree', '-r', '--name-only', c.sha).split('\n').filter((f) => f === rel || f.startsWith(rel + '/'));
      const name = then.length ? then : isFile ? git('log', '--follow', '--name-only', '--format=', '-1', c.sha, '--', rel).split('\n').filter(Boolean) : [];
      extract(repo, c.sha, path.join(dir, id), name);
      md.push(`- \`${id}/\` ${c.date}, ${c.author}: ${c.subject}`);
    }
    md.push('\n## Every commit, newest first\n');
    const seen = new Set();
    commits.forEach((c, i) => {
      md.push(`- ${c.date} ${c.sha.slice(0, 10)} ${c.author}: ${c.subject} (${c.size} lines)` + (i < 80 ? ` diff: \`diffs/${c.date}-${c.sha.slice(0, 7)}.diff\`` : ''));
      if (i < 80) fs.writeFileSync(path.join(dir, 'diffs', `${c.date}-${c.sha.slice(0, 7)}.diff`), git('show', '--format=%H%n%an %ad%n%n%B', '--date=short', '--no-color', c.sha, '--', rel) + '\n');
    });
    // The pull requests behind the key versions and the biggest changes say why.
    const why = [];
    for (const c of [...keys, ...biggest]) for (const n of prNumbers(c.subject)) {
      if (seen.has(n) || seen.size >= 15) continue;
      seen.add(n);
      const p = prView(repo, n, 'number,title,body');
      if (p) why.push(`### #${n} ${p.title}\n\n${clip((p.body || '(no description)').replace(/\r/g, ''), 2500)}\n`);
    }
    if (why.length) md.push('\n## Pull request descriptions\n', ...why);
    fs.writeFileSync(path.join(dir, 'HISTORY.md'), md.join('\n') + '\n');
  });
  return {
    kind: 'history', dir, trees, parents, tags, top: tip,
    label: `history of ${rel.split('/').pop()}`, slug: 'history-' + rel.replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(-48),
    question: `How did ${rel.split('/').pop()} get to be the way it is, and why?`,
    style: 'How it got this way', intro: 'history-intro.md', vars: { target: rel, count: String(commits.length), first: oldest.date },
  };
}

// ---------- an incident: the notes, the code as it was, and the fix if known ----------
// `notes` is a file or folder of text (postmortem, timeline, logs); `fix` is a pull request number or a commit.
export function incidentSource(repo, ref, notes, fix, cacheDir) {
  const git = gitIn(repo);
  const abs = path.resolve(notes.replace(/^~/, process.env.HOME));
  if (!fs.existsSync(abs)) throw new Error(`no notes at ${notes}`);
  const textFiles = (fs.statSync(abs).isDirectory() ? fs.readdirSync(abs, { recursive: true }).map((f) => path.join(abs, f)) : [abs])
    .filter((f) => fs.statSync(f).isFile() && fs.statSync(f).size < 2e6 && /\.(md|txt|log|json|ya?ml|csv)$|^[^.]+$/i.test(path.basename(f)));
  let stack = null, then;
  if (fix && /^#?\d+$/.test(String(fix))) {
    stack = { chain: [prView(repo, String(fix).replace('#', ''))] };
    if (!stack.chain[0]) throw new Error(`can't read pull request ${fix}`);
  } else if (fix) {
    const sha = resolveCommit(repo, assertRef(String(fix), '--fix'));
    if (!sha) throw new Error(`can't resolve --fix ${fix}`);
    stack = { commit: sha };
  }
  if (!stack) {
    then = resolveCommit(repo, ref);
    if (!then) throw new Error(`can't resolve ${ref}`);
  }
  const key = stack?.chain ? 'pr' + stack.chain[0].number + '-' + stack.chain[0].headRefOid.slice(0, 7) : stack ? short(stack.commit) : short(then);
  // The notes are part of the key: editing them, or another folder's notes with the same name, builds a new workspace.
  const notesHash = crypto.createHash('sha256').update(JSON.stringify(textFiles.map((f) => [f, fs.statSync(f).size, fs.statSync(f).mtimeMs]))).digest('hex').slice(0, 8);
  const dir = path.join(cacheDir, `incident-${path.basename(abs).replace(/\.\w+$/, '').replace(/[^a-z0-9]+/gi, '-').slice(0, 30)}-${key}-${notesHash}`);
  let trees, parents = {}, tags, top, build;
  if (stack?.chain) {
    const s = layoutStack(repo, stack.chain, dir);
    ({ trees, parents, tags, top } = s);
    build = s.build;
  } else if (stack) {
    const base = git('rev-parse', stack.commit + '^');
    trees = { base, fix: stack.commit, repo: stack.commit };
    parents = { fix: base };
    tags = { base: 'before the fix', fix: 'the fix', repo: 'unchanged' };
    top = stack.commit;
    build = () => {
      extract(repo, stack.commit, path.join(dir, 'repo'));
      extract(repo, base, path.join(dir, 'base'), changed(repo, base, stack.commit, 'MD'));
      extract(repo, stack.commit, path.join(dir, 'fix'), changed(repo, base, stack.commit, 'AMR'));
      fs.mkdirSync(path.join(dir, 'diffs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'diffs', 'fix.diff'), git('show', '--no-color', stack.commit) + '\n');
    };
  } else {
    trees = { repo: then };
    tags = { repo: 'the code then' };
    top = then;
    build = () => extract(repo, then, path.join(dir, 'repo'));
  }
  trees.notes = 'dir:' + path.join(dir, 'notes');
  tags.notes = 'notes';
  workspace(dir, 'INCIDENT.md', () => {
    build();
    const nd = path.join(dir, 'notes');
    fs.mkdirSync(nd, { recursive: true });
    for (const f of textFiles) {
      const to = path.join(nd, fs.statSync(abs).isDirectory() ? path.relative(abs, f) : path.basename(f));
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(f, to);
    }
    const md = ['# Incident\n', `- \`notes/\`: what people wrote down (${textFiles.length} file${textFiles.length === 1 ? '' : 's'}). Read these first.`,
      stack?.chain ? `- The fix is pull request #${stack.chain[0].number} "${stack.chain[0].title}": \`base/\` is the code before it, \`pr-${stack.chain[0].number}/\` the files it changed, \`diffs/\` its diff, \`PRS.md\` its description, \`repo/\` the whole repository with the fix.`
        : stack ? `- The fix is commit ${short(stack.commit)}: \`base/\` is the code before it, \`fix/\` the files it changed, \`diffs/fix.diff\` the commit, \`repo/\` the whole repository with the fix.`
          : `- \`repo/\`: the whole repository at ${short(then)} (${day(repo, then)}), the code as it was. No fix was given; say what the notes propose and whether the code shows it.`];
    fs.writeFileSync(path.join(dir, 'INCIDENT.md'), md.join('\n') + '\n');
  });
  return {
    kind: 'incident', dir, trees, parents, tags, top,
    label: 'incident: ' + path.basename(abs).replace(/\.\w+$/, '').replace(/[-_]+/g, ' '), slug: 'incident-' + path.basename(abs).replace(/\.\w+$/, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase().slice(0, 40),
    question: 'What went wrong, why did the code allow it, how was it fixed, and what should the next person on call watch for?',
    style: 'Incident walkthrough', intro: 'incident-intro.md', vars: {}, quiz: true,
    prs: stack?.chain?.map((p) => ({ number: p.number, title: p.title, url: p.url, state: p.state })),
  };
}
