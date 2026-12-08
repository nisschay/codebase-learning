// `learn-code areas`: the learner's own map of what they know. The agent reads the repository and writes its areas
// (what each does, its folders) and how they connect; this checks every path against the commit, adds what git knows
// (how many files, who to ask), and opens a page where the learner marks each area Know, Fuzzy or New to me. The
// ratings go into their progress, and the agent starts next to what they know: a fuzzy area beside a known one first.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { loadProgress, saveProgress, today } from './progress.mjs';
import { knowers } from './who.mjs';
import { buildPage, openBrowser } from '../pages.mjs';
import { table } from './md.mjs';

export const AREAS_USAGE = `usage: learn-code areas [--repo .]                 the areas, this learner's ratings and where to start
       learn-code areas set <file.json | ->            save the areas the agent wrote (checked against the commit)
       learn-code areas rate [--no-open]               a page to mark each area Know, Fuzzy or New to me
  The areas file, written by the agent after reading the repository:
    { "summary": "<what this codebase is, one sentence>",
      "areas": [{ "id": "retry-loop", "name": "Retry loop", "does": "<what it does, one plain sentence>",
                  "paths": ["src/retry/", "src/retry.py"], "start": "src/retry.py:40" }],
      "links": [{ "from": "retry-loop", "to": "wait", "label": "asks how long" }] }
  4 to 14 areas; names up to 28 characters, "does" up to 110, link labels up to 24; "start" (optional) is the
  line to read first. Saved to <repo>/.learn-code/areas.json with the commit, for the team to share.`;

export const RATINGS = { know: 'Know', fuzzy: 'Fuzzy', unknown: 'New to me' };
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
      if (!text || +m[2] < 1 || +m[2] > text.split('\n').length) err.push(`${at}: start ${a.start} is not a <file>:<line> at ${repo.short}`);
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

export function loadAreas(repo) {
  try { return JSON.parse(fs.readFileSync(file(repo), 'utf8')); } catch { return null; }
}

// What git adds to each area: how many files, the last change, and who to ask (git only, so it stays fast).
function enrich(repo, d) {
  const files = repo.files();
  return { ...d, areas: d.areas.map((a) => {
    const mine = files.filter((f) => a.paths.some((p) => f === p.replace(/\/$/, '') || f.startsWith(p.replace(/\/?$/, '/'))));
    const people = knowers(repo, a.paths.map((p) => ({ label: p, path: p.replace(/\/$/, '') })), { useGh: false }).filter((p) => p.active).slice(0, 2).map((p) => p.name);
    return { ...a, files: mine.length, people };
  }) };
}

const list = (xs) => xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}` : xs.join('');

// Where to start: fuzzy areas next to known ones first (the next step from what they know), then new areas that
// connect to known or fuzzy ones. Returns [{ id, name, why }].
export function startHere(d, ratings) {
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
    table(['area', 'what it does', 'where', 'start reading', ...(rated ? ['they said'] : [])], d.areas.map((a) => [a.name, a.does, a.paths.join(', '), a.start || '', ...(rated ? [RATINGS[ratings[a.id]] || 'not rated'] : [])])), ''];
  if (d.links?.length) out.push('How they connect: ' + d.links.map((l) => `${d.areas.find((a) => a.id === l.from).name} ${l.label} ${d.areas.find((a) => a.id === l.to).name}`).join('; ') + '.', '');
  if (!rated) out.push(`Not rated by ${repo.learner()} yet: \`learn-code areas rate\` opens the page.`);
  else {
    const s = startHere(d, ratings);
    out.push(`Rated on ${rated.date}${rated.note ? `; their note: "${rated.note}"` : ''}.`, '');
    out.push(s.length ? 'Start here, in order:\n' + s.map((x, i) => `${i + 1}. ${x.name} (${x.why})`).join('\n') : 'They know every area: go deeper (a break-it drill, the why of the strangest code) rather than wider.');
  }
  return out.join('\n') + '\n';
}

// Serves the page on this machine only, waits for Done, and saves the ratings. Resolves with the saved entry.
function rate(repo, d, prev, { open = true, timeoutMin = 30 } = {}) {
  const p = loadProgress(repo);
  const page = buildPage('areas', { repo: path.basename(repo.root), learner: p.data.learner, ...enrich(repo, d), commit: repo.commit.slice(0, 10), ratings: prev?.ratings || {}, ratingNames: RATINGS });
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.method === 'GET' && (req.url === '/' || req.url.startsWith('/?'))) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(page); }
      if (req.method === 'POST' && req.url === '/save') {
        let body = '';
        req.on('data', (c) => { body += c; if (body.length > 1e5) req.destroy(); });
        req.on('end', () => {
          let got;
          try { got = JSON.parse(body); } catch { res.writeHead(400); return res.end('bad json'); }
          const ratings = Object.fromEntries(d.areas.map((a) => [a.id, RATINGS[got.ratings?.[a.id]] ? got.ratings[a.id] : 'unknown']));
          const entry = { commit: repo.commit, date: today(), ratings, names: Object.fromEntries(d.areas.map((a) => [a.id, a.name])), note: String(got.note || '').slice(0, 500) };
          p.data.areas = entry;
          saveProgress(p);
          res.writeHead(200, { 'content-type': 'application/json' });
          res.end(JSON.stringify({ start: startHere(d, ratings) }));
          clearTimeout(timer);
          setTimeout(() => server.close(() => resolve(entry)), 200);
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });
    const timer = setTimeout(() => { server.close(); reject(new UsageError(`no answer from the page in ${timeoutMin} minutes; run learn-code areas rate again`)); }, timeoutMin * 60e3);
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}/`;
      console.log(`The areas page is at ${url}\nMark each area Know, Fuzzy or New to me, then press Done. Waiting...`);
      if (open) openBrowser(url);
    });
  });
}

export async function areasCommand(argv) {
  const sub = ['set', 'rate'].includes(argv[0]) ? argv[0] : null;
  let o;
  try { o = parseArgs({ args: sub ? argv.slice(1) : argv, strict: true, allowPositionals: true, options: { repo: { type: 'string' }, 'no-open': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }); } catch (e) { throw new UsageError(e.message); }
  if (o.values.help) return console.log(AREAS_USAGE);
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
    console.log(`Saved ${saved.areas.length} areas and ${saved.links.length} links to ${path.relative(process.cwd(), file(repo)) || file(repo)} (commit it for the team).\nNext: learn-code areas rate, so the learner marks what they know.`);
    return;
  }
  const d = loadAreas(repo);
  if (!d) throw new UsageError(`no areas for this repository yet. Read the code, write them as JSON, and save them with learn-code areas set <file>:\n\n${AREAS_USAGE}`);
  const prev = loadProgress(repo).data.areas;
  if (sub === 'rate') {
    const entry = await rate(repo, d, prev, { open: !o.values['no-open'] });
    process.stdout.write('\nSaved.\n\n' + report(repo, d, entry));
    return;
  }
  process.stdout.write(report(repo, d, prev));
}
