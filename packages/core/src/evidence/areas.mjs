// `learn-code areas`: the repository's areas and what this learner knows of each. The agent reads the repository and
// writes its areas (what each does, its folders) and how they connect; `set` checks every path against the commit.
// The agent asks the learner which areas they know and records it with `rate`, so the next session starts next to
// what they know: a fuzzy area beside a known one first.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { openRepo, lineCount } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { loadProgress, saveProgress, today } from './progress.mjs';
import { table } from './md.mjs';

const AREAS_USAGE = `usage: learn-code areas [--repo .] [--focus <id>]                       the areas, this learner's ratings and where to start
       learn-code areas set <file.json | ->                  save the areas the agent wrote (checked against the commit)
       learn-code areas rate --know <ids> --fuzzy <ids>      record what the learner said they know (comma-separated
                                                             area ids; every other area is new to them)
  The areas file, written by the agent after reading the repository:
    { "summary": "<what this codebase is, one sentence>",
      "areas": [{ "id": "retry-loop", "name": "Retry loop", "does": "<what it does, one plain sentence>",
                  "paths": ["src/retry/", "src/retry.py"], "start": "src/retry.py:40" }],
      "links": [{ "from": "retry-loop", "to": "wait", "label": "asks how long" }] }
  4 to 14 areas; names up to 28 characters, "does" up to 110, link labels up to 24; "start" (optional) is the
  line to read first. Saved to <repo>/.learn-code/areas.json with the commit, for the team to share.`;

const RATINGS = { know: 'Know', fuzzy: 'Fuzzy', unknown: 'New to me' };
const file = (repo) => path.join(repo.root, '.learn-code', 'areas.json');

const isPath = (repo, p) => repo.has(p.replace(/\/$/, '')) || repo.files().some((f) => f.startsWith(p.replace(/\/?$/, '/')));

export function checkAreas(repo, d) {
  const err = [];
  if (!d || typeof d !== 'object') return ['the areas file is not a JSON object'];
  if (typeof d.summary !== 'string' || !d.summary.trim()) err.push('summary: one sentence saying what this codebase is');
  const areas = Array.isArray(d.areas) ? d.areas : [];
  if (areas.length < 4 || areas.length > 14) err.push(`areas: 4 to 14 (got ${areas.length})`);
  const ids = new Set();
  for (const [i, a] of areas.entries()) {
    const at = `areas[${i}]${a?.id ? ` (${a.id})` : ''}`;
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(a?.id || '')) err.push(`${at}: id is lowercase words joined by dashes`);
    if (ids.has(a.id)) err.push(`${at}: id ${a.id} is used twice`);
    ids.add(a.id);
    if (!a.name || a.name.length > 28) err.push(`${at}: name is 1 to 28 characters`);
    if (!a.does || a.does.length > 110) err.push(`${at}: does is one plain sentence, up to 110 characters`);
    if (!Array.isArray(a.paths) || !a.paths.length) err.push(`${at}: paths lists its files or folders`);
    for (const p of a.paths || []) if (!isPath(repo, p)) err.push(`${at}: ${p} is not a file or folder at ${repo.short}`);
    if (a.start) {
      const m = /^(.+):(\d+)$/.exec(a.start);
      const text = m && repo.has(m[1]) ? repo.read(m[1]) : null;
      if (!text || +m[2] < 1 || +m[2] > lineCount(text)) err.push(`${at}: start ${a.start} is not a <file>:<line> at ${repo.short}`);
    }
  }
  const links = Array.isArray(d.links) ? d.links : [];
  if (links.length > areas.length * 3) err.push(`links: at most ${areas.length * 3}; keep the ones a newcomer needs`);
  for (const [i, l] of links.entries()) {
    if (!ids.has(l?.from) || !ids.has(l?.to)) err.push(`links[${i}]: from and to are area ids (${l?.from} -> ${l?.to})`);
    if (l?.from === l?.to) err.push(`links[${i}]: an area does not link to itself`);
    if (!l?.label || l.label.length > 24) err.push(`links[${i}]: label is 1 to 24 characters, e.g. "calls", "reads from"`);
  }
  return err;
}

function loadAreas(repo) {
  try { return JSON.parse(fs.readFileSync(file(repo), 'utf8')); } catch { return null; }
}

const list = (xs) => xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs.join('');

// Where to start: fuzzy areas next to known ones first (the next step from what they know), then new areas that
// connect to known or fuzzy ones. Returns [{ id, name, why }].
function startHere(d, ratings) {
  const names = Object.fromEntries(d.areas.map((a) => [a.id, a.name]));
  const nb = new Map(d.areas.map((a) => [a.id, new Set()]));
  for (const l of d.links || []) { nb.get(l.from)?.add(l.to); nb.get(l.to)?.add(l.from); }
  const r = (id) => ratings[id] || 'unknown';
  return d.areas.filter((a) => r(a.id) !== 'know').map((a) => {
    const known = [...nb.get(a.id)].filter((x) => r(x) === 'know'), fuzzy = [...nb.get(a.id)].filter((x) => r(x) === 'fuzzy');
    const score = (r(a.id) === 'fuzzy' ? 2 : 1) + 1.5 * known.length + 0.5 * fuzzy.length;
    const why = `${RATINGS[r(a.id)].toLowerCase()}${known.length ? `, next to ${list(known.map((x) => names[x]))}, which you know` : fuzzy.length ? `, next to ${list(fuzzy.map((x) => names[x]))}` : ''}`;
    return { id: a.id, name: a.name, why, score };
  }).sort((a, b) => b.score - a.score).slice(0, 3);
}

function report(repo, d, rated) {
  const ratings = rated?.ratings || {};
  const out = [`# Areas of ${path.basename(repo.root)}`, '', d.summary, '', `Written at ${String(d.commit).slice(0, 10)}${d.commit !== repo.commit ? ` (this checkout is at ${repo.commit.slice(0, 10)}; rewrite the areas if the code moved)` : ''}.`, '',
    table(['id', 'area', 'what it does', 'where', 'start reading', ...(rated ? ['they said'] : [])], d.areas.map((a) => [a.id, a.name, a.does, a.paths.join(', '), a.start || '', ...(rated ? [RATINGS[ratings[a.id]] || 'not rated'] : [])])), ''];
  if (d.commit !== repo.commit) {
    const changed = repo.changedFilesSince(d.commit);
    if (!changed) out.push('Map revision unavailable. Recheck every area against this checkout.', '');
    else {
      const files = [...changed];
      const touched = d.areas.filter(a => a.paths.some(p => {
        const prefix = p.replace(/\/$/, '');
        return changed.has(prefix) || files.some(f => f.startsWith(prefix + '/'));
      }) || (a.start && changed.has(a.start.replace(/:\d+$/, ''))));
      if (touched.length) out.push('Recheck changed paths in ' + list(touched.map(a => a.name)) + ' and their connections.', '');
    }
  }
  if (d.links?.length) out.push('How they connect: ' + d.links.map((l) => `${d.areas.find((a) => a.id === l.from).name} ${l.label} ${d.areas.find((a) => a.id === l.to).name}`).join('; ') + '.', '');
  if (!rated) out.push(`Not rated by ${repo.learner()} yet: ask which areas they know, then \`learn-code areas rate --know <ids> --fuzzy <ids>\`.`);
  else {
    const s = startHere(d, ratings);
    out.push(`Rated on ${rated.date}.`, '');
    out.push(s.length ? 'Start here, in order:\n' + s.map((x, i) => `${i + 1}. ${x.name} (${x.why})`).join('\n') : 'They know every area: go deeper (a break-it drill, the why of the strangest code) rather than wider.');
  }
  return out.join('\n') + '\n';
}

// Comma-separated area ids, each one checked against the saved areas.
function ids(d, s, flag) {
  const known = new Set(d.areas.map((a) => a.id));
  const out = (s || '').split(',').map((x) => x.trim()).filter(Boolean);
  const bad = out.filter((x) => !known.has(x));
  if (bad.length) throw new UsageError(`--${flag}: no area ${bad.join(', ')}; the ids are ${[...known].join(', ')}`);
  return out;
}

export async function areasCommand(argv) {
  const sub = ['set', 'rate'].includes(argv[0]) ? argv[0] : null;
  let o;
  try {
    o = parseArgs({ args: sub ? argv.slice(1) : argv, strict: true, allowPositionals: true, options: {
      focus: { type: 'string' }, repo: { type: 'string' }, know: { type: 'string' }, fuzzy: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  if (o.values.help) return console.log(AREAS_USAGE);
  if (sub && o.values.focus !== undefined) throw new UsageError('--focus is for reading an area map.');
  const repo = openRepo(o.values.repo || '.');
  if (sub === 'set') {
    const src = o.positionals[0];
    if (!src) throw new UsageError('areas set takes the areas file (or - for stdin)');
    let d;
    try { d = JSON.parse(src === '-' ? fs.readFileSync(0, 'utf8') : fs.readFileSync(src, 'utf8')); } catch (e) { throw new UsageError(`can't read the areas: ${e.message}`); }
    const err = checkAreas(repo, d);
    if (err.length) throw new UsageError('the areas need fixing:\n  - ' + err.join('\n  - '));
    const saved = { summary: d.summary.trim(), commit: repo.commit, written: today(), areas: d.areas.map(({ id, name, does, paths, start }) => ({ id, name, does, paths, ...(start ? { start } : {}) })), links: (d.links || []).map(({ from, to, label }) => ({ from, to, label })) };
    fs.mkdirSync(path.dirname(file(repo)), { recursive: true });
    fs.writeFileSync(file(repo), JSON.stringify(saved, null, 2) + '\n');
    console.log(`Saved ${saved.areas.length} areas and ${saved.links.length} links to ${path.relative(process.cwd(), file(repo)) || file(repo)} (commit it for the team).\nNext: ask the learner which areas they know, then learn-code areas rate --know <ids> --fuzzy <ids>.`);
    return;
  }
  const d = loadAreas(repo);
  if (!d) throw new UsageError(`no areas for this repository yet. Read the code, write them as JSON, and save them with learn-code areas set <file>:\n\n${AREAS_USAGE}`);
  const p = loadProgress(repo);
  if (sub === 'rate') {
    const know = ids(d, o.values.know, 'know'), fuzzy = ids(d, o.values.fuzzy, 'fuzzy');
    const both = know.filter((x) => fuzzy.includes(x));
    if (both.length) throw new UsageError(`${both.join(', ')} cannot be both known and fuzzy`);
    const ratings = Object.fromEntries(d.areas.map((a) => [a.id, know.includes(a.id) ? 'know' : fuzzy.includes(a.id) ? 'fuzzy' : 'unknown']));
    p.data.areas = { commit: repo.commit, date: today(), ratings, names: Object.fromEntries(d.areas.map((a) => [a.id, a.name])) };
    saveProgress(p);
    process.stdout.write('Saved.\n\n' + report(repo, d, p.data.areas));
    return;
  }
  const focus = o.values.focus;
  if (focus === undefined) return process.stdout.write(report(repo, d, p.data.areas));
  if (!d.areas.some(a => a.id === focus)) throw new UsageError('no area ' + focus);
  const links = (d.links || []).filter(l => l.from === focus || l.to === focus);
  const visible = new Set([focus, ...links.flatMap(l => [l.from, l.to])]);
  const areas = d.areas.filter(a => visible.has(a.id));
  process.stdout.write(report(repo, { ...d, links, areas }, p.data.areas));
}
