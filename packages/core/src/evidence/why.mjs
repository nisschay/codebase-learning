// `learn-code why <file>:<line>[-<end>]`: the written history behind some lines. The commits that touched them
// (git log -L, which follows renames), their PRs, descriptions, discussion and line review comments, linked issues,
// the repo's docs that name the file, and who wrote and reviewed it. It says plainly when none of that explains
// anything. Nothing here reads code: which tests pin the lines is shown by running them without the lines
// (`learn-code trace ... --edit <file>:<lines>= --baseline`).
// --card saves a rationale card (written by the agent) under <repo>/.learn-code/why/, pinned to the lines' content.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { openRepo, repoPath, parseLocation, linesOf, lineCount, sha256, locate } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { isBot } from './history.mjs';
import { code, clip, short, clipLines, numbered, fenceFor, table, plural, more } from './md.mjs';

const WHY_USAGE = `usage: learn-code why <file>:<line>[-<end>] [--repo .] [--ref HEAD] [--names <a,b>] [--card <file or ->] [--no-gh]
  Prints the written history behind those lines: commits (following renames), PRs, descriptions, review comments,
  linked issues, the repo's docs that name the file, and who wrote and reviewed it.
  --names <a,b>        also list docs that mention these names (the function or constant the lines belong to)
  --card <file|->      save a rationale card you wrote (markdown) to <repo>/.learn-code/why/, pinned to these lines
  --no-gh              skip GitHub
  What the lines guard is shown by running without them, in a scratch copy:
    learn-code trace "<test command>" --edit '<file>:<start>-<end>=' --baseline`;

const MAX_DETAIL = 8;

// Commits from `git log -L`, newest first: [{ sha, author, date, subject, body, diff, paths }].
export function lineHistory(repo, file, start, end) {
  const out = repo.git('log', '-L', `${start},${end}:${file}`, '--format=%x1e%H%x1f%aN%x1f%as%x1f%s%x1f%b%x1d', repo.commit);
  return out.split('\x1e').filter((r) => r.includes('\x1d')).map((rec) => {
    const [head, diff] = rec.split('\x1d');
    const [sha, author, date, subject, body] = head.split('\x1f');
    const paths = new Set([...diff.matchAll(/^(?:---|\+\+\+) [ab]\/(.+)$/gm)].map((m) => m[1]));
    return { sha, author: repo.person(author), date, subject, body: body.trim(), diff: diff.trim(), paths: [...paths], created: /^--- \/dev\/null$/m.test(diff) };
  });
}

// "Title (#123)" (a squash merge), "Merge pull request #123 from ...", or "... (pull request #123)" (some forges' merges).
const prFromSubject = (s) => +((/\((?:#|pull request #)(\d+)\)\s*$/.exec(s) || /^Merge pull request #(\d+)/.exec(s) || [])[1] || 0) || null;
const TRAILER = /^(Co-authored-by|Signed-off-by|Reviewed-by|Change-Id|Cherry-picked from):.*$/gim;
const cleanBody = (b) => b.replace(TRAILER, '').trim();
// PR templates: HTML comments, unticked boxes and headings with nothing under them say nothing.
function cleanPrBody(b) {
  const heading = (l) => /^#{1,6}\s/.test(l);
  const lines = (b || '').replace(/<!--[\s\S]*?-->/g, '').split('\n').filter((l) => !/^\s*[-*] \[ \]/.test(l));
  const kept = lines.filter((l, i) => {
    if (!heading(l)) return true;
    const next = lines.slice(i + 1).find((n) => n.trim());
    return next !== undefined && !heading(next);
  });
  return kept.join('\n').replace(/\n{3,}/g, '\n\n').trim();
}

// The pull requests behind some commits. A subject naming the PR is enough; otherwise GitHub is searched for the
// commit, one call each, so only the commits in `search` (default: all of them) are looked up. Each commit gets
// `prs`, and `unsearched` when it was not looked up.
export function prsFor(repo, commits, search = commits) {
  const gh = repo.gh();
  const lookup = new Set(search.map((c) => c.sha));
  const found = new Map(); // number -> { number, commits: [] }
  for (const c of commits) {
    const nums = new Set();
    const n = prFromSubject(c.subject);
    if (n) nums.add(n);
    c.unsearched = Boolean(gh && !n && !lookup.has(c.sha));
    if (gh && !n && !c.unsearched) for (const p of gh.json(['pr', 'list', '--search', c.sha, '--state', 'merged', '--json', 'number', '--limit', '3']) || []) nums.add(p.number);
    for (const x of nums) (found.get(x) || found.set(x, { number: x, commits: [] }).get(x)).commits.push(c.sha.slice(0, 10));
    c.prs = [...nums];
  }
  return [...found.values()];
}

function prDetail(repo, number, paths, start, end) {
  const gh = repo.gh();
  const pr = gh.json(['pr', 'view', String(number), '--json', 'number,title,url,author,body,mergedAt,reviews,comments,closingIssuesReferences,headRefName,baseRefName']);
  if (!pr) return null;
  const lineComments = gh.lines(['api', `repos/${gh.repo}/pulls/${number}/comments`, '--paginate', '--jq', '.[] | {path, line, original_line, body, user: .user.login}']) || [];
  const near = (c) => Math.min(...[c.line, c.original_line].filter(Boolean).map((l) => (l >= start && l <= end ? 0 : Math.min(Math.abs(l - start), Math.abs(l - end)))), 1e6);
  const onFile = lineComments.filter((c) => paths.includes(c.path)).sort((a, b) => near(a) - near(b));
  return { ...pr, onFile, otherLineComments: lineComments.length - onFile.length };
}

const TRUNKS = /^(main|master|release|develop|development|staging|production|prod)$/;

function pushLineComments(out, d, paths) {
  const lineC = dedupe(d.onFile, (c) => c.body);
  const people = lineC.filter((c) => !isBot(c.user)), bots = lineC.filter((c) => isBot(c.user));
  if (people.length) out.push(`Review comments on ${paths.length > 1 ? 'this file (or its earlier names)' : 'this file'}, nearest these lines first:`, ...people.slice(0, 6).map((c) => `- ${c.path}:${c.line || c.original_line} ${c.user}: ${clip(c.body, 400).replace(/\n+/g, ' ')}`), more(6, people.length, 'comments'), '');
  if (bots.length) out.push(`Automated review comments on this file (from bots, not people; ${bots.length}):`, ...bots.slice(0, 2).map((c) => `- ${c.path}:${c.line || c.original_line} ${c.user}: ${clip(c.body, 300).replace(/\n+/g, ' ')}`), '');
  if (!people.length && !bots.length) out.push(`No line review comments on this file${d.otherLineComments ? ` (${plural(d.otherLineComments, 'comment')} on other files)` : ''}.`, '');
}

const ISSUE_REF = /\b(?:fix(?:es|ed)?|close[sd]?|resolve[sd]?|refs?|related to|see)\s+#(\d+)\b/gi;
const TICKET = /\b[A-Z][A-Z0-9]{1,9}-\d{1,6}\b/g;

function dedupe(items, key) {
  const seen = new Set();
  return items.filter((x) => { const k = key(x).replace(/\s+/g, ' ').trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; });
}

function cardsDir(repo) {
  return path.join(repo.root, '.learn-code', 'why');
}

// Saved rationale cards whose lines overlap file:start-end, with whether those lines changed since.
function savedCards(repo, file, start, end) {
  const dir = cardsDir(repo);
  if (!fs.existsSync(dir)) return [];
  const text = repo.read(file);
  const out = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.md'))) {
    const card = parseCard(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (!card || card.file !== file) continue;
    const now = locate(text, card);
    const s = now.start ?? card.start, e = now.end ?? card.end;
    if (s <= end && e >= start) out.push({ path: path.join('.learn-code', 'why', f), ...card, now });
  }
  return out;
}

function parseCard(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) return null;
  const meta = Object.fromEntries(m[1].split('\n').map((l) => /^(\w+):\s*(.*)$/.exec(l)).filter(Boolean).map((x) => [x[1], x[2].trim()]));
  const [s, e] = (meta.lines || '').split('-').map(Number);
  if (!meta.file || !s || !meta.hash) return null;
  return { file: meta.file, start: s, end: e || s, hash: meta.hash, commit: meta.commit, saved: meta.saved, by: meta.by, body: m[2].trim() };
}

function saveCard(repo, file, start, end, text, body) {
  if (!body.trim()) throw new UsageError('the card is empty');
  const slug = `${file.replace(/[^\w.-]+/g, '-')}-L${start}-${end}`.replace(/^-+/, '');
  const target = path.join(cardsDir(repo), slug + '.md');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const meta = ['---', `file: ${file}`, `lines: ${start}-${end}`, `commit: ${repo.commit}`, `hash: ${sha256(linesOf(text, start, end))}`, `saved: ${new Date().toISOString().slice(0, 10)}`, `by: ${repo.learner()}`, '---', ''];
  fs.writeFileSync(target, meta.join('\n') + body.trim() + '\n');
  return target;
}

function whyReport(repo, file, start, end, { useGh = true, names = [] } = {}) {
  const text = repo.read(file);
  const total = lineCount(text);
  if (end > total) throw new UsageError(`${file} has ${total} lines at ${repo.short}; asked for ${start}-${end}`);
  if (!useGh) repo.disableGh();
  const out = [];
  out.push(`# Why: ${file}:${start}${end > start ? '-' + end : ''}`, '',
    `Evidence gathered by \`learn-code why\` at commit ${repo.commit} (\`${repo.ref}\`) from git${repo.gh() ? ' and GitHub' : ''}. Nothing here was written by a model; quote it, and mark any reason it does not state as a guess.`, '',
    '## The lines', '', code(numbered(text, start, end), fenceFor(file)), '');

  const cards = savedCards(repo, file, start, end);
  if (cards.length) {
    out.push('## Saved rationale cards', '');
    for (const c of cards) {
      const state = { same: 'the lines are unchanged since', moved: `the lines are unchanged but now at ${c.now.start}-${c.now.end}; written at`, changed: 'the lines CHANGED since it was written at', gone: 'the file is gone since' }[c.now.status];
      out.push(`**${c.path}** (lines ${c.start}-${c.end}, by ${c.by || 'unknown'} on ${c.saved || '?'}; ${state} ${String(c.commit).slice(0, 10)})`, '', clip(c.body, 2500), '');
    }
  }

  // ---------- commits ----------
  const commits = lineHistory(repo, file, start, end);
  out.push(`## Commits that touched these lines (${commits.length}, newest first)`, '');
  if (!commits.length) out.push('git log -L found no commit (the file may be untracked at this ref).', '');
  // The newest commits and the one that wrote the lines first are shown in full, and only their PRs are searched
  // for on GitHub (one call each), so a line with a long history does not take a minute.
  const detail = commits.length > MAX_DETAIL ? [...commits.slice(0, MAX_DETAIL - 1), commits.at(-1)] : commits;
  const prs = prsFor(repo, commits, detail);
  const unsearched = commits.filter((c) => c.unsearched).length;
  out.push(table(['commit', 'date', 'author', 'subject', 'PR'], commits.slice(0, 30).map((c) => [c.sha.slice(0, 10), c.date, c.author, short(c.subject, 90), c.unsearched ? 'not looked up' : c.prs.map((n) => '#' + n).join(' ')])), more(30, commits.length, 'older commits'), '');
  if (unsearched) out.push(`The PRs of ${plural(unsearched, 'commit')} between were not looked up on GitHub; for one of them: \`gh pr list --search <commit> --state merged\`.`, '');
  for (const c of detail) {
    out.push(`### ${c.sha.slice(0, 10)} ${c.date} ${c.author}: ${short(c.subject, 120)}${c.created ? ' (created the file)' : ''}`);
    const body = cleanBody(c.body);
    if (body) out.push('', clip(body, 700));
    out.push('', code(clipLines(c.diff.replace(/^diff --git.*\n(?:(?:index|similarity|rename|new file|deleted file).*\n)*/gm, ''), 30), 'diff'), '');
  }
  if (commits.length > detail.length) out.push(`(${commits.length - detail.length} commits between are listed in the table only.)`, '');

  // ---------- pull requests ----------
  const gh = repo.gh();
  const paths = [...new Set([file, ...commits.flatMap((c) => c.paths)])];
  const prDetails = [];
  out.push('## Pull requests', '');
  if (!gh) out.push(`PR text not fetched: ${repo.ghWhy}.${prs.length ? ` PR numbers from commit subjects: ${prs.map((p) => '#' + p.number).join(', ')}. Read them with \`gh pr view <n> --comments\`.` : ''}`, '');
  else if (!prs.length) out.push('No merged PR contains these commits (they may have been pushed directly).', '');
  else {
    const newestFirst = prs.slice(0, 5);
    const loaded = newestFirst.map((p) => ({ p, d: prDetail(repo, p.number, paths, start, end) }));
    // A PR that merges one long-lived branch into another (release into main) carries many changes; the PR that
    // brought this change into the first branch explains it better, so promotions go last.
    const promotion = (d) => d && TRUNKS.test(d.headRefName || '');
    loaded.sort((a, b) => promotion(a.d) - promotion(b.d));
    for (const { p, d } of loaded) {
      if (!d) { out.push(`### #${p.number}: could not be read with gh`, ''); continue; }
      prDetails.push(d);
      if (promotion(d)) out.push(`### #${d.number} ${d.title} (promotes ${d.headRefName} into ${d.baseRefName})`, '', `${d.url}; merged ${String(d.mergedAt || '').slice(0, 10)}. A branch promotion carries many changes; its text rarely explains one line.`, '');
      if (promotion(d)) { pushLineComments(out, d, paths); continue; }
      const reviewers = dedupe((d.reviews || []).filter((r) => !isBot(r.author?.login) && r.author?.login !== d.author?.login), (r) => r.author.login + r.state);
      out.push(`### #${d.number} ${d.title}`, '', `${d.url}; by ${d.author?.login || '?'}, merged ${String(d.mergedAt || '').slice(0, 10) || '?'}; commits ${p.commits.join(', ')}. Reviews: ${reviewers.length ? reviewers.map((r) => `${r.author.login} (${r.state.toLowerCase().replace(/_/g, ' ')})`).join(', ') : 'none by a person'}.`, '');
      const body = cleanPrBody(d.body);
      out.push(body ? `Description:\n\n${clip(body, 1500).split('\n').map((l) => '> ' + l).join('\n')}` : 'Description: empty.', '');
      const human = (xs) => xs.filter((x) => !isBot(x.author?.login ?? x.user));
      const talk = dedupe([...human(d.comments || []).map((c) => ({ who: c.author?.login, body: c.body })), ...human(d.reviews || []).filter((r) => r.body).map((r) => ({ who: r.author?.login, body: r.body }))], (x) => x.body);
      if (talk.length) out.push('Discussion:', ...talk.slice(0, 5).map((c) => `- ${c.who}: ${clip(c.body, 400).replace(/\n+/g, ' ')}`), more(5, talk.length, 'comments'), '');
      pushLineComments(out, d, paths);
    }
    if (prs.length > newestFirst.length) out.push(`(${prs.length - newestFirst.length} older PRs not opened: ${prs.slice(newestFirst.length).map((p) => '#' + p.number).join(', ')}.)`, '');
  }

  // ---------- issues and tickets ----------
  const issueNums = new Set();
  for (const d of prDetails) {
    for (const i of d.closingIssuesReferences || []) issueNums.add(i.number);
    for (const m of (d.body || '').matchAll(ISSUE_REF)) issueNums.add(+m[1]);
  }
  for (const c of commits) for (const m of c.body.matchAll(ISSUE_REF)) issueNums.add(+m[1]);
  const prNums = new Set(prs.map((p) => p.number));
  const issues = [];
  if (gh) for (const n of [...issueNums].filter((n) => !prNums.has(n)).slice(0, 3)) {
    const i = gh.json(['issue', 'view', String(n), '--json', 'number,title,state,body,url']);
    if (i) issues.push(i);
  }
  const tickets = [...new Set([...commits.flatMap((c) => `${c.subject}\n${c.body}`.match(TICKET) || []), ...prDetails.flatMap((d) => `${d.title}\n${d.body}`.match(TICKET) || [])])].filter((t) => !/^(UTF|ISO|SHA|HTTP|TLS|RFC|AES|RSA)-/.test(t));
  if (issues.length || tickets.length || issueNums.size) {
    out.push('## Linked issues', '');
    for (const i of issues) out.push(`- #${i.number} ${i.title} (${i.state.toLowerCase()}, ${i.url}): ${clip(cleanPrBody(i.body), 500).replace(/\n+/g, ' ') || 'no description'}`);
    if (!gh && issueNums.size) out.push(`- referenced but not fetched: ${[...issueNums].map((n) => '#' + n).join(', ')}`);
    if (tickets.length) out.push(`- ticket keys mentioned (not fetched; look them up in your tracker): ${tickets.slice(0, 8).join(', ')}`);
    out.push('');
  }

  // ---------- docs ----------
  const notes = writtenDown(repo, file, names);
  if (notes.length) {
    out.push('## Written down elsewhere', '', `Docs in the repo (decision records, guides, agent instructions, learnings) that name this file${names.length ? ' or ' + names.map((n) => '`' + n + '`').join(', ') : ''}. They may say why, or state a rule these lines follow; check their date against the commits above.`, '');
    for (const n of notes) out.push(`- \`${n.file}\` (${n.names.map((x) => '`' + x + '`').join(', ')})`, ...n.hits.slice(0, 2).map((h) => `  - ${n.file}:${h.line} ${short(h.text.trim(), 140)}`));
    out.push('');
  }

  // ---------- people ----------
  const wrote = new Map();
  for (const c of commits) wrote.set(c.author, (wrote.get(c.author) || 0) + 1);
  const since = new Date(new Date(repo.date() + 'T00:00:00Z').getTime() - 730 * 864e5).toISOString().slice(0, 10);
  const recent = new Map();
  for (const a of (repo.gitOk('log', '--follow', `--since=${since}`, '--format=%aN', repo.commit, '--', file) || '').split('\n').filter(Boolean).map((a) => repo.person(a))) recent.set(a, (recent.get(a) || 0) + 1);
  const reviewed = new Map();
  for (const d of prDetails) for (const r of d.reviews || []) if (!isBot(r.author?.login) && r.author?.login !== d.author?.login) reviewed.set(r.author.login, [...new Set([...(reviewed.get(r.author.login) || []), '#' + d.number])]);
  const fmt = (m) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([n, c]) => `${n} (${c})`).join(', ');
  out.push('## Who knows it', '', `- Wrote these lines: ${fmt(wrote) || 'nobody found'}`, `- Changed ${file} in the two years before this commit: ${fmt(recent) || 'nobody'}`,
    `- Reviewed the PRs above: ${gh ? ([...reviewed].map(([n, p]) => `${n} (${p.join(', ')})`).join(', ') || 'no person left a review') : 'unknown without GitHub'}`, '');

  // ---------- verdict ----------
  const reasons = [];
  const bodies = commits.filter((c) => cleanBody(c.body).length >= 30).length;
  const described = prDetails.filter((d) => cleanPrBody(d.body).length >= 40).length;
  const reviewNotes = prDetails.reduce((n, d) => n + d.onFile.filter((c) => !isBot(c.user)).length + (d.comments || []).filter((c) => !isBot(c.author?.login)).length, 0);
  if (bodies) reasons.push(`${plural(bodies, 'commit message')} with a body`);
  if (described) reasons.push(`${plural(described, 'PR description')}`);
  if (reviewNotes) reasons.push(`${plural(reviewNotes, 'review comment')} by people`);
  if (issues.length) reasons.push(`${plural(issues.length, 'linked issue')}`);
  out.push('## What the history explains', '');
  if (commits.length === 1 && commits[0].created) out.push(`- These lines have not changed since ${file} was created in ${commits[0].sha.slice(0, 10)} ("${short(commits[0].subject, 80)}").`);
  if (reasons.length) out.push(`- Written explanations exist: ${reasons.join(', ')}. Read them above; they are the only receipts for "why".`);
  else out.push('- **History explains nothing here.** No commit body, PR description, human review comment or linked issue says why these lines exist. Any reason is a guess (appears, not is) until a run without them shows what they guard.');
  if (!gh) out.push(`- GitHub was not checked (${repo.ghWhy}), so PR descriptions and reviews may say more.`);
  out.push(`- Whether a test depends on these lines is only known by running without them: \`learn-code trace "<the test command>" --edit '${file}:${start}${end > start ? '-' + end : ''}=' --baseline\`.`);
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

// Docs (Markdown and friends) that mention the file's name or the names in these lines, most names first.
const DOC_PATHS = [':(glob)**/*.md', ':(glob)**/*.mdx', ':(glob)**/*.rst', ':(glob)**/*.adoc', ':(glob)**/*.txt'];
function writtenDown(repo, file, names, limit = 6) {
  const base = path.basename(file).replace(/\.[^.]+$/, '');
  // A file's own name says little when it is generic (index, utils); names the agent passes are used as given.
  const own = base.length >= 5 && !/^(index|main|utils?|helpers?|common|types?|models?|views?|init|config|__init__)$/i.test(base) ? [base] : [];
  const wanted = [...new Set([...own, ...names.filter((n) => n.length >= 3)])];
  if (!wanted.length) return [];
  const byFile = new Map();
  for (const h of repo.grep(wanted, { fixed: true, word: true, pathspecs: DOC_PATHS })) {
    if (/(^|\/)(CHANGELOG|CHANGES|HISTORY)[^/]*$/i.test(h.file) || h.file.startsWith('.learn-code/') || /(^|\/)(node_modules|vendor|third_party)\//.test(h.file) || /requirements[^/]*\.txt$/.test(h.file)) continue;
    const e = byFile.get(h.file) || byFile.set(h.file, { file: h.file, names: new Set(), hits: [] }).get(h.file);
    const found = wanted.filter((n) => new RegExp(`\\b${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(h.text));
    found.forEach((n) => e.names.add(n));
    if (e.hits.length < 3) e.hits.push(h);
  }
  return [...byFile.values()].map((e) => ({ ...e, names: [...e.names] }))
    .sort((a, b) => b.names.length - a.names.length || b.hits.length - a.hits.length || a.file.localeCompare(b.file)).slice(0, limit);
}

export async function whyCommand(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, strict: true, allowPositionals: true, options: { repo: { type: 'string' }, ref: { type: 'string' }, names: { type: 'string' }, card: { type: 'string' }, 'no-gh': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  if (o.values.help) return console.log(WHY_USAGE);
  if (o.positionals.length !== 1) throw new UsageError('why needs exactly one <file>:<line>[-<end>]');
  const v = o.values;
  const repo = openRepo(v.repo || '.', v.ref || 'HEAD');
  const loc = parseLocation(o.positionals[0]);
  const file = repoPath(repo, loc.file);
  const text = repo.read(file);
  if (text === null) throw new UsageError(`${file} is binary or unreadable`);

  if (v.card !== undefined) {
    const body = v.card === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(path.resolve(v.card), 'utf8');
    const saved = saveCard(repo, file, loc.start, loc.end, text, body);
    console.log(`saved ${saved}\nIt is pinned to the content of ${file}:${loc.start}-${loc.end} at ${repo.short}; \`learn-code why\` shows it next time and says if those lines changed.`);
    return;
  }
  const names = (v.names || '').split(',').map((n) => n.trim()).filter(Boolean);
  process.stdout.write(whyReport(repo, file, loc.start, loc.end, { useGh: !v['no-gh'], names }));
}
