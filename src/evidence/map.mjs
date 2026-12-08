// `learn-code map`: the facts about a repository at one commit that git knows and a reader cannot see by opening
// files: what is in it, the guides the team wrote, where the build and CI files are, which files change most, and who
// knows each area. It does not guess entry points, a reading order or commands from code: the agent reads the build
// files and CI config it lists, in whatever language they are, and finds those itself.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { openRepo, NOISE } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { commitsWithFiles, yearBefore, projectPrefix, areaOf, ownership, topAuthors, isBot } from './history.mjs';
import { table, more, plural } from './md.mjs';

export const MAP_USAGE = `usage: learn-code map [--repo .] [--ref HEAD] [--write] [--no-gh]
  Prints what git knows about the repository at the commit: what is in it, the team's own guides, the build and CI
  files at its top (where the real commands are), the files that change most, and who knows each area.
  --write   also save it to <repo>/.learn-code/map.md (with the commit it was built from)
  --no-gh   skip GitHub (reviewers per area)`;

const RECENT_MAX = 20000;

// Guides the team wrote for people and for coding agents: the rules code alone does not show.
export function teamGuides(files) {
  const docs = files.filter((f) => !NOISE.test(f));
  const pick = (re, max = 6) => docs.filter((f) => re.test(f)).sort((a, b) => a.split('/').length - b.split('/').length || a.localeCompare(b)).slice(0, max);
  const skills = docs.filter((f) => /(^|\/)\.(claude|agents|codex|cursor)\/skills\/[^/]+\/SKILL\.md$/.test(f) && !/\/learn-code\//.test(f));
  return {
    agents: pick(/^(([^/]+\/)?(CLAUDE|AGENTS|GEMINI)\.md|\.cursorrules|\.windsurfrules|\.github\/copilot-instructions\.md|\.cursor\/rules\/[^/]+)$/),
    skills: skills.map((f) => ({ file: f, name: f.split('/').at(-2), dir: path.posix.dirname(path.posix.dirname(f)) + '/' })),
    architecture: pick(/(^|\/)(ARCHITECTURE\.md|docs\/([^/]+\/)*[^/]*architecture[^/]*\.md)$/i),
    decisions: pick(/(^|\/)(docs\/)?(adrs?|decisions?)\/[^/]+\.md$|(^|\/)docs\/([^/]+\/)*[^/]*(decision|adr-?\d)[^/]*\.md$/i, 8),
    lessons: pick(/(^|\/)(LEARNINGS|LESSONS)\.md$|(^|\/)\.claude\/learnings\/LEDGER\.md$/i, 8),
    contributing: pick(/^(README|CONTRIBUTING|DEVELOPMENT)\.md$/i, 3),
  };
}

// CI is where the commands that are really run live, whatever the language.
const CI = /^(\.github\/workflows\/[^/]+\.ya?ml|\.gitlab-ci\.yml|\.circleci\/config\.yml|Jenkinsfile|bitbucket-pipelines\.yml|azure-pipelines\.yml|\.buildkite\/[^/]+\.ya?ml|\.travis\.yml|codemagic\.yaml|bitrise\.yml|fastlane\/Fastfile)$/;
// Top-level folders copied in rather than written here (vendored repositories, reference copies, imported data): many
// files, few commits. Counting them as the team's code would swamp every number below.
export function copiedIn(repo, files) {
  const counts = new Map();
  for (const f of files) if (f.includes('/')) counts.set(f.split('/')[0], (counts.get(f.split('/')[0]) || 0) + 1);
  return [...counts].filter(([, n]) => n >= 1000).map(([dir, n]) => ({ dir: dir + '/', files: n, commits: +(repo.gitOk('rev-list', '--count', repo.commit, '--', dir) || 0) }))
    .filter((d) => d.commits * 50 < d.files);
}

// Areas for "who knows what": top folders, and one level further inside a folder that holds a quarter of the files
// across several subfolders (a monorepo's apps/ and packages/), where the top folder alone says nothing.
export function areaFn(files, prefix) {
  const level1 = (f) => areaOf(f, prefix);
  const size = new Map(), kids = new Map();
  for (const f of files) {
    const a = level1(f);
    size.set(a, (size.get(a) || 0) + 1);
    const rest = f.slice(a.length).split('/');
    if (a.endsWith('/') && rest.length > 1) (kids.get(a) || kids.set(a, new Set()).get(a)).add(rest[0]);
  }
  const split = new Set([...size].filter(([a, n]) => n > files.length / 4 && (kids.get(a)?.size || 0) >= 2).map(([a]) => a));
  return (f) => {
    const a = level1(f);
    if (!split.has(a)) return a;
    const rest = f.slice(a.length).split('/');
    return rest.length > 1 ? `${a}${rest[0]}/` : `${a}(files here)`;
  };
}

const extOf = (f) => { const b = path.posix.basename(f); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : '(no extension)'; };

export function buildMap(repo, { useGh = true } = {}) {
  if (!useGh) repo.disableGh();
  const all = repo.files();
  const kept = all.filter((f) => !NOISE.test(f));
  const copied = copiedIn(repo, kept);
  const isCopied = (f) => copied.some((d) => f.startsWith(d.dir));
  const files = kept.filter((f) => !isCopied(f));
  const since = yearBefore(repo.date());
  const recent = commitsWithFiles(repo, { since, max: RECENT_MAX });
  const churn = new Map(), lastTouch = new Map(), touchers = new Map();
  for (const c of recent) for (const f of c.files) {
    if (NOISE.test(f) || isCopied(f) || !repo.has(f)) continue;
    churn.set(f, (churn.get(f) || 0) + 1);
    if (!lastTouch.has(f)) lastTouch.set(f, c);
    (touchers.get(f) || touchers.set(f, new Set()).get(f)).add(c.author);
  }
  const prefix = projectPrefix(files);
  const out = [];
  out.push(`# Repo map: ${path.basename(repo.root)}`, '',
    `Built by \`learn-code map\` from commit ${repo.commit} (\`${repo.ref}\`, committed ${repo.date()}), from git${repo.gh() && useGh ? ' and GitHub' : ''} only. It does not read code: find the entry points, the commands and a reading order in the build files, CI config and guides it lists. Nothing here was written by a model.`, '');

  // ---------- what is here ----------
  const byExt = new Map();
  for (const f of files) byExt.set(extOf(f), (byExt.get(extOf(f)) || 0) + 1);
  const authors = new Set(recent.filter((c) => c.files.some((f) => !isCopied(f))).map((c) => c.author));
  out.push('## What is here', '',
    `- ${plural(files.length, 'file')}${all.length > kept.length ? ` (and ${all.length - kept.length} vendored, generated, lock or binary files left out)` : ''}; by type: ${[...byExt].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([e, n]) => `${e} ${n}`).join(', ') || 'none'}.`,
    prefix ? `- Most files live under \`${prefix}\` (${Math.round(100 * files.filter((f) => f.startsWith(prefix)).length / Math.max(1, files.length))}%).` : '- Files start at the repository root.',
    ...copied.map((d) => `- Copied in, not written here (many files, few commits), and left out of everything below: \`${d.dir}\` (${plural(d.files, 'file')} in ${plural(d.commits, 'commit')}).`),
    `- ${plural(recent.length, 'commit')} (merges left out) by ${plural(authors.size, 'author')} in the year before this commit${recent.length >= RECENT_MAX ? ` (counting stopped at ${RECENT_MAX})` : ''}.`, '');

  // ---------- the team's own guides ----------
  const g = teamGuides(all.filter((f) => !isCopied(f)));
  if (Object.values(g).some((x) => x.length)) {
    out.push("## The team's own guides", '', 'Written by the team for people and coding agents. Read them first: they name the entry points, the commands and the rules the code alone does not show.', '');
    if (g.contributing.length) out.push(`- Start here: ${g.contributing.map((f) => `\`${f}\``).join(', ')}`);
    if (g.agents.length) out.push(`- Instructions for coding agents: ${g.agents.map((f) => `\`${f}\``).join(', ')}`);
    if (g.architecture.length) out.push(`- Architecture: ${g.architecture.map((f) => `\`${f}\``).join(', ')}`);
    if (g.decisions.length) out.push(`- Decision records: ${g.decisions.map((f) => `\`${f}\``).join(', ')}`);
    if (g.lessons.length) out.push(`- Lessons learned: ${g.lessons.map((f) => `\`${f}\``).join(', ')}`);
    for (const dir of [...new Set(g.skills.map((x) => x.dir))]) {
      const mine = g.skills.filter((x) => x.dir === dir);
      out.push(`- ${plural(mine.length, 'agent skill')} in \`${dir}\`: ${mine.slice(0, 14).map((x) => x.name).join(', ')}${mine.length > 14 ? `, and ${mine.length - 14} more` : ''}`);
    }
    out.push('');
  }

  // ---------- build and CI files ----------
  const top = files.filter((f) => !f.includes('/') && !/\.(md|txt|png|jpe?g)$/i.test(f) && !/^(LICEN[CS]E|NOTICE|CODEOWNERS)/i.test(f));
  const nested = prefix ? files.filter((f) => f.startsWith(prefix) && !f.slice(prefix.length).includes('/') && !/\.(md|txt)$/i.test(f)) : [];
  const ci = files.filter((f) => CI.test(f));
  out.push('## Build and CI files', '', 'The commands the team really runs are declared here (CI outranks a README). Read them to find how to set up, run and test the code, and where it starts.', '');
  const folders = new Map();
  for (const f of kept) if (f.includes('/')) folders.set(f.split('/')[0] + '/', (folders.get(f.split('/')[0] + '/') || 0) + 1);
  out.push(`- Files at the top: ${top.length ? top.slice(0, 30).map((f) => `\`${f}\``).join(', ') + (top.length > 30 ? `, and ${top.length - 30} more` : '') : 'none'}`);
  if (folders.size) out.push(`- Folders at the top, by files: ${[...folders].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 16).map(([d, n]) => `\`${d}\` (${n}${copied.some((c) => c.dir === d) ? ', copied in' : ''})`).join(', ')}${folders.size > 16 ? `, and ${folders.size - 16} more` : ''}`);
  if (nested.length) out.push(`- At the top of \`${prefix}\`: ${nested.slice(0, 20).map((f) => `\`${f.slice(prefix.length)}\``).join(', ')}${nested.length > 20 ? `, and ${nested.length - 20} more` : ''}`);
  out.push(`- CI: ${ci.length ? ci.slice(0, 12).map((f) => `\`${f}\` (${plural(churn.get(f) || 0, 'commit')} in 12 mo)`).join(', ') + (ci.length > 12 ? `, and ${ci.length - 12} more` : '') : 'none found in the repository (it may run elsewhere: ask)'}`, '');

  // ---------- where the work happens ----------
  const hot = [...churn].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 15);
  out.push('## Files that change most', '', 'Commits in the year before this commit (two or more). Where the work happens, and where a newcomer\'s first change will likely land; not necessarily where to start reading.', '');
  out.push(table(['file', 'commits (12 mo)', 'authors', 'last change'], hot.map(([f, n]) => [`\`${f}\``, n, touchers.get(f).size, `${lastTouch.get(f).date} ${lastTouch.get(f).author}`])) || 'No file changed more than once in the year before this commit.', '');

  // ---------- who knows what ----------
  out.push(...whoKnows(repo, { prefix, recent, useGh, files, isCopied }));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}

function whoKnows(repo, { prefix, recent, useGh, files, isCopied }) {
  const out = ['## Who knows what', '', `Authors per area in the year before this commit (git, mailmapped names)${useGh ? ' and reviewers of recently merged PRs (GitHub logins)' : ''}. Ask them; check the history before trusting a name.`, ''];
  const area = areaFn(files, prefix);
  const sizes = new Map();
  for (const f of files) sizes.set(area(f), (sizes.get(area(f)) || 0) + 1);
  // Areas that still have files and were written here; a folder deleted since has nobody to ask about it.
  const live = (m) => new Map([...m].filter(([a]) => sizes.has(a)));
  const ours = (cs) => cs.map((c) => ({ ...c, files: c.files.filter((f) => !isCopied(f)) }));
  const areas = live(ownership(ours(recent), prefix, area));
  const deep = live(ownership(ours(commitsWithFiles(repo, { max: 10000 })), prefix, area));

  let reviewers = null, ghNote = '';
  if (useGh) {
    const gh = repo.gh();
    if (!gh) ghNote = `Reviewers not shown: ${repo.ghWhy}.`;
    else {
      const prs = gh.json(['pr', 'list', '--state', 'merged', '--limit', '150', '--json', 'number,author,files,reviews'], 120000);
      if (!prs) ghNote = 'Reviewers not shown: gh pr list failed.';
      else {
        reviewers = new Map();
        for (const pr of prs) {
          const logins = new Set((pr.reviews || []).map((r) => r.author?.login).filter((l) => !isBot(l) && l !== pr.author?.login));
          for (const a of new Set((pr.files || []).map((f) => area(f.path)))) for (const l of logins) {
            const m = reviewers.get(a) || reviewers.set(a, new Map()).get(a);
            m.set(l, (m.get(l) || 0) + 1);
          }
        }
        ghNote = `Reviewers come from the last ${prs.length} merged PRs.`;
      }
    }
  }

  const rows = [...areas.values()].sort((a, b) => b.commits - a.commits).slice(0, 14);
  const warnings = [];
  out.push(table(['area', 'files', 'commits (12 mo)', 'recent authors', ...(reviewers ? ['reviewers'] : []), 'last change'], rows.map((a) => {
    const authors = topAuthors(a.authors);
    const share = authors[0][1] / a.commits;
    if (a.commits >= 4 && share >= 0.7) warnings.push(`- \`${a.area}\`: ${authors[0][0]} made ${Math.round(share * 100)}% of the last year's ${a.commits} commits.`);
    else if (a.authors.size === 1 && a.commits >= 2) warnings.push(`- \`${a.area}\`: only ${authors[0][0]} changed it in the last year.`);
    const rev = reviewers?.get(a.area);
    return [`\`${a.area}\``, sizes.get(a.area) || 0, a.commits, authors.map(([n, c]) => `${n} (${c})`).join(', '), ...(reviewers ? [rev ? topAuthors(rev).map(([n, c]) => `${n} (${c})`).join(', ') : 'none found'] : []), `${a.last.date} ${a.last.author}`];
  })) || 'No commits in the year before this commit.');
  const quiet = [...deep.values()].filter((d) => !areas.has(d.area) && !/\(/.test(d.area) && sizes.has(d.area)).sort((a, b) => b.commits - a.commits);
  if (areas.size > rows.length) out.push('', `(${areas.size - rows.length} quieter areas not shown.)`);
  if (quiet.length && recent.length < RECENT_MAX) out.push('', `No commits in the last year: ${quiet.slice(0, 8).map((d) => `\`${d.area}\` (last ${d.last.date} by ${d.last.author}; most history: ${topAuthors(d.authors, 1)[0][0]})`).join(', ')}${more(8, quiet.length, 'quiet areas')}.`);
  for (const d of deep.values()) {
    const [name, n] = topAuthors(d.authors, 1)[0] || [];
    if (d.commits >= 10 && n / d.commits >= 0.75 && sizes.has(d.area) && !warnings.some((w) => w.includes(`\`${d.area}\``))) warnings.push(`- \`${d.area}\`: ${name} wrote ${Math.round((100 * n) / d.commits)}% of its history (${d.commits} commits).`);
  }
  const everyone = new Set(recent.map((c) => c.author));
  if (everyone.size === 1) out.push('', `**Knowledge held by one person**: only ${[...everyone][0]} committed in the last year, so every area depends on them.`);
  else if (warnings.length) out.push('', '**Knowledge held by one person** (if they are away, nobody else has recent history here):', ...warnings.slice(0, 10), more(10, warnings.length, 'areas'));
  if (ghNote) out.push('', ghNote);
  return out;
}

export async function mapCommand(argv) {
  let o;
  try { o = parseArgs({ args: argv, strict: true, options: { repo: { type: 'string' }, ref: { type: 'string' }, write: { type: 'boolean' }, 'no-gh': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help) return console.log(MAP_USAGE);
  const repo = openRepo(o.repo || '.', o.ref || 'HEAD');
  const text = buildMap(repo, { useGh: !o['no-gh'] });
  process.stdout.write(text);
  if (o.write) {
    const file = path.join(repo.root, '.learn-code', 'map.md');
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, `<!-- learn-code map; commit: ${repo.commit}; regenerate with: learn-code map --write -->\n${text}`);
    console.error(`saved ${file}`);
  }
}

// The commit a saved map was built from, or null.
export function savedMapCommit(text) {
  return (/<!-- learn-code map; commit: ([0-9a-f]{40})/.exec(text || '') || [])[1] || null;
}
