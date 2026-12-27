// `learn-code-media motion <spec.json>`: a launch reel or a concept animation from a spec the agent writes.
// The agent reads the code and the PRs and writes the scenes; this checks every claim it can against git and GitHub
// (code lines, diff counts, PR titles, the source of every number), voices the narration, checks the layout and
// renders frames from motion/motion.html. Nothing here reads or understands code.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RUNS, CACHE, ROOT, expandHome } from './paths.mjs';
import { words } from './text.mjs';
import { narrate } from './voice.mjs';
import { layoutCheck, stills, renderVideo } from './render.mjs';
import { UsageError } from 'learn-code/errors';

export const MOTION_USAGE = `usage: learn-code-media motion <spec.json | -> [--repo <path>] [--music <audio file>] [--slug <name>] [--check-only] [--no-video]
  Renders a video the agent described scene by scene: a launch reel (hero, statement, metric, list, wipe, outro),
  a concept animation (concept scenes: shapes, math and motion on black, in the manner of 3Blue1Brown), or custom
  scenes drawn by the spec's own code. Mix them freely. The spec format: @README@
  --repo <path>      the repository that code, diff, PR and source references are checked against (default: the
                     spec's "repo", else the current folder)
  --json <text>      read a short non-sensitive spec from one argument instead of a file
  --lesson-step <n>  narrate step n of an exported lesson JSON using its first cited line (one repository per step)
  --music <file>     an audio bed under the whole video (you must have the rights to it)
  --music-start <s>  where in the music to start, in seconds, e.g. on its first beat
  --check-only       check the spec and the layout, and stop
  --no-video         stills only
  -                  read the spec from standard input
Writes ~/.learn-code/runs/<slug>/: spec.json, stills/, video.mp4 and, when scenes are narrated, captions.srt.`;

export const KINDS = { hero: 3.2, statement: 3.6, metric: 3.8, list: 4.6, wipe: 0.7, outro: 3.6, concept: null, custom: null };
const TONES = ['paper', 'ink', 'accent', 'black'];
const OBJECTS = { circle: ['at', 'r'], dot: ['at'], rect: ['at', 'w', 'h'], line: ['from', 'to'], arrow: ['from', 'to'], polygon: ['points'], path: ['points'],
  text: ['at', 'text'], tex: ['at', 'tex'], number: ['at', 'value'], code: ['at'], array: ['at', 'values'], axes: ['at', 'w', 'h', 'x', 'y'], plot: ['axes', 'fn'], bars: ['axes', 'values'] };
const ACTIONS = ['create', 'write', 'fadeIn', 'fadeOut', 'move', 'shift', 'scale', 'color', 'indicate', 'set', 'count', 'transform', 'along', 'swap'];
const LEAD = 0.4, TAIL = 0.7;

const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });
const tryGit = (repo, ...a) => { try { return git(repo, ...a); } catch { return null; } };

// Every number on a metric names where it came from, and the source must exist: a PR, a commit, a file and line at
// the spec's commit, or a web page (not checked offline).
function checkSource(src, ctx, at, err) {
  if (typeof src !== 'string' || !src.trim()) { err.push(`${at}: needs \`source\`: where the number comes from (PR #N, a commit, path:line, or a URL)`); return; }
  const pr = /^(?:PR\s*)?#(\d+)$/i.exec(src.trim()), sha = /^[0-9a-f]{7,64}$/.exec(src.trim()), line = /^(.+):(\d+)$/.exec(src.trim());
  if (/^https?:\/\/\S+$/.test(src.trim())) return;
  if (pr) { if (!ctx.pr(+pr[1])) err.push(`${at}: source PR #${pr[1]} was not found in this repository`); return; }
  if (sha) { if (!ctx.repo || tryGit(ctx.repo, 'cat-file', '-e', `${src.trim()}^{commit}`) === null) err.push(`${at}: source commit ${src} is not in the repository`); return; }
  if (line) {
    const lines = ctx.file(line[1]);
    if (!lines) err.push(`${at}: source ${line[1]} does not exist at ${ctx.commitShort || 'the spec commit'}`);
    else if (+line[2] < 1 || +line[2] > lines.length) err.push(`${at}: source ${src} is past the end of the file (${lines.length} lines)`);
    return;
  }
  err.push(`${at}: source "${src}" is not a PR (#N), a commit, path:line or a URL`);
}

// Numbers in a metric, compared in one unit when they measure the same thing.
const UNITS = { ns: ['time', 1e-9], 'µs': ['time', 1e-6], us: ['time', 1e-6], ms: ['time', 1e-3], s: ['time', 1], sec: ['time', 1], min: ['time', 60], h: ['time', 3600],
  b: ['size', 1], kb: ['size', 1e3], mb: ['size', 1e6], gb: ['size', 1e9], kib: ['size', 1024], mib: ['size', 1048576], gib: ['size', 1073741824] };
export function compare(before, after) {
  const ub = UNITS[String(before.unit || '').toLowerCase()], ua = UNITS[String(after.unit || '').toLowerCase()];
  let b = +before.value, a = +after.value, dim = null;
  if (ub && ua && ub[0] === ua[0]) { b *= ub[1]; a *= ua[1]; dim = ub[0]; } else if ((before.unit || '') !== (after.unit || '')) return null;
  if (!(b > 0) || !(a > 0) || a === b) return null;
  const r = Math.max(a, b) / Math.min(a, b), x = r >= 100 ? Math.round(r).toLocaleString('en-US') : r >= 10 ? r.toFixed(0) : r.toFixed(1);
  const word = { time: ['faster', 'slower'], size: ['smaller', 'larger'] }[dim] || ['lower', 'higher'];
  return { ratio: `${x}× ${a < b ? word[0] : word[1]}`, share: Math.min(a, b) / Math.max(a, b) };
}

// The checks that need no browser, and what the page needs filled in from git and GitHub.
export function checkSpec(spec, { repo = null, gh = defaultGh, baseDir = process.cwd() } = {}) {
  const err = [];
  if (!spec || typeof spec !== 'object') return { err: ['the spec is not a JSON object'] };
  if (typeof spec.title !== 'string' || !spec.title.trim()) err.push('the spec needs a "title"');
  if (!Array.isArray(spec.scenes) || !spec.scenes.length) return { err: [...err, 'the spec needs "scenes", a list of at least one scene'] };
  let commit = null;
  if (spec.commit) {
    commit = repo && tryGit(repo, 'rev-parse', '--verify', '--quiet', `${spec.commit}^{commit}`)?.trim();
    if (!commit) err.push(`commit ${spec.commit} is not in ${repo ? 'the repository' : 'any repository (give --repo)'}`);
  }
  const files = new Map(), prs = new Map();
  const ctx = {
    repo, commitShort: commit?.slice(0, 8),
    file: (f) => { if (!repo || !commit) return null; if (!files.has(f)) { const t = tryGit(repo, 'show', `${commit}:${f}`); files.set(f, t == null ? null : t.replace(/\n$/, '').split('\n')); } return files.get(f); },
    pr: (n) => { if (!repo) return null; if (!prs.has(n)) prs.set(n, gh(repo, n)); return prs.get(n); },
  };
  const needCommit = (at) => { if (!commit) err.push(`${at}: code and diffs are read at the spec's "commit"; add one`); return !!commit; };
  const range = (at, file, start, end, max) => {
    if (!needCommit(at)) return null;
    const lines = ctx.file(file);
    if (!lines) { err.push(`${at}: ${file} does not exist at ${commit.slice(0, 8)}`); return null; }
    if (!(start >= 1) || !(end >= start) || end > lines.length) { err.push(`${at}: ${file}:${start}-${end} is out of range (the file has ${lines.length} lines)`); return null; }
    if (end - start + 1 > max) { err.push(`${at}: shows ${end - start + 1} lines; at most ${max} fit`); return null; }
    const out = lines.slice(start - 1, end).map((l) => l.replace(/\t/g, '    '));
    const ind = Math.min(...out.filter((l) => l.trim()).map((l) => l.match(/^ */)[0].length));
    return out.map((l) => l.slice(Number.isFinite(ind) ? ind : 0));
  };
  const ids = new Set();
  const scenes = spec.scenes.map((sc, i) => {
    const at = `scene ${i + 1}${sc && sc.id ? ` "${sc.id}"` : ''}`;
    const out = { ...sc };
    if (!sc || typeof sc !== 'object') { err.push(`${at}: not an object`); return out; }
    if (!/^[a-z][a-z0-9-]{0,31}$/.test(sc.id || '')) err.push(`${at}: needs an "id" of lowercase letters, digits and hyphens`);
    else if (ids.has(sc.id)) err.push(`${at}: id is used twice`); else ids.add(sc.id);
    if (!(sc.kind in KINDS)) { err.push(`${at}: kind must be one of ${Object.keys(KINDS).join(', ')}`); return out; }
    if (sc.tone && !TONES.includes(sc.tone)) err.push(`${at}: tone must be one of ${TONES.join(', ')}`);
    if (sc.dur != null && !(sc.dur > 0 && sc.dur <= 60)) err.push(`${at}: dur is seconds, more than 0 and at most 60`);
    if (KINDS[sc.kind] === null && sc.dur == null && !sc.say) err.push(`${at}: a ${sc.kind} scene needs "dur" (seconds) or "say"`);
    if (sc.say != null) {
      if (typeof sc.say !== 'string' || !sc.say.trim()) err.push(`${at}: say must be the words to speak`);
      else {
        if (/[_`\\{}[\]<>]|\b[a-z]+[A-Z]\w*\b|\b\w+\.\w+\(/.test(sc.say)) err.push(`${at}: say has code-like text a voice can't read; write it as plain words`);
        for (const s of sc.say.match(/[^.!?]+[.!?]*/g) || []) if (words(s) > 26) err.push(`${at}: sentence "${s.trim().slice(0, 40)}..." is ${words(s)} words; keep sentences under 22`);
      }
    }
    const req = (ok, msg) => { if (!ok) err.push(`${at}: ${sc.kind} ${msg}`); };
    const str = (v, max) => typeof v === 'string' && v.trim() && v.length <= max;
    if (sc.kind === 'hero') req(str(sc.title, 40), 'needs a "title" of at most 40 characters');
    if (sc.kind === 'outro') req(str(sc.title, 30), 'needs a "title" of at most 30 characters');
    if ((sc.kind === 'hero' || sc.kind === 'outro') && sc.chip) req(str(sc.chip.label, 8), 'chip.label is at most 8 characters, to fit on the chip');
    if (sc.kind === 'statement') {
      req(Array.isArray(sc.lines) && sc.lines.length >= 1 && sc.lines.length <= 4 && sc.lines.every((l) => str(l, 40)), 'needs "lines": 1 to 4 lines of at most 40 characters');
      if (sc.checks) req(Array.isArray(sc.checks) && sc.checks.length <= 5 && sc.checks.every((c) => str(c, 40)), 'checks: at most 5, each at most 40 characters');
      const c = sc.card;
      if (c) {
        if (c.type === 'code') { const lines = range(`${at} card`, c.file, c.start, c.end, 12); if (lines) out.card = { ...c, lines }; }
        else if (c.type === 'diff') {
          if (needCommit(`${at} card`)) {
            const base = c.base && tryGit(repo, 'rev-parse', '--verify', '--quiet', `${c.base}^{commit}`)?.trim();
            const head = commit;
            if (!base) err.push(`${at}: the diff card needs "base", a commit or branch to compare the spec commit with`);
            else {
              const ns = tryGit(repo, 'diff', '--numstat', base, head, '--', c.file);
              const m = ns && /^(\d+)\t(\d+)\t/.exec(ns);
              if (!m) err.push(`${at}: ${c.file} did not change between ${c.base} and ${spec.commit}`);
              else out.card = { ...c, added: +m[1], removed: +m[2], range: `${base.slice(0, 7)}..${head.slice(0, 7)}` };
            }
          }
        } else if (c.type === 'clip') {
          const file = c.file && fromDir(baseDir, c.file);
          const okRange = Number.isFinite(c.from) && Number.isFinite(c.to) && c.to > c.from && c.to - c.from <= 10;
          if (!file || !fs.existsSync(file)) err.push(`${at}: clip file ${c.file} does not exist`);
          else if (!okRange) err.push(`${at}: a clip needs "from" and "to" in seconds, at most 10 seconds apart`);
          else out.card = { ...c, file, fps: 30 };
        } else if (c.type === 'terminal') req(Array.isArray(c.lines) && c.lines.length >= 1 && c.lines.length <= 10 && c.lines.every((l) => typeof l === 'string' && l.length <= 60), 'terminal card: 1 to 10 lines of at most 60 characters');
        else if (c.type === 'list') req(Array.isArray(c.items) && c.items.length >= 1 && c.items.length <= 6 && c.items.every((x) => str(x.label, 26)), 'list card: 1 to 6 items with a "label" of at most 26 characters');
        else err.push(`${at}: card.type must be code, diff, terminal, list or clip`);
      }
    }
    if (sc.kind === 'metric') {
      const m = sc.metric || {};
      req(str(sc.label, 60), 'needs a "label" of at most 60 characters: what was measured');
      const num = (v) => v && Number.isFinite(+v.value) && String(v.value).length <= 8;
      req(num(m.before) && num(m.after), 'needs metric.before and metric.after, each { "value": number, "unit": "ms" }');
      checkSource(m.source, ctx, at, err);
      if (num(m.before) && num(m.after)) {
        const c = compare(m.before, m.after);
        out.metric = { ...m, before: { ...m.before, text: fmt(m.before.value) }, after: { ...m.after, text: fmt(m.after.value) }, ...(c ? { ratio: c.ratio, share: c.share } : {}) };
      }
    }
    if (sc.kind === 'list') {
      req(str(sc.title, 40), 'needs a "title" of at most 40 characters');
      req(Array.isArray(sc.items) && sc.items.length >= 1 && sc.items.length <= 30, 'needs 1 to 30 "items"');
      const cited = (sc.items || []).map((it) => it && it.pr).filter(Number.isInteger);
      if (new Set(cited).size !== cited.length) err.push(`${at}: a PR is listed twice`);
      const count = /^\D*(\d+)\b/.exec(sc.title || '');
      if (count && Array.isArray(sc.items) && +count[1] !== sc.items.length) err.push(`${at}: the title says ${count[1]}, but the list has ${sc.items.length} items`);
      out.items = (sc.items || []).map((it, k) => {
        if (typeof it === 'string') return it;
        if (it && Number.isInteger(it.pr)) {
          const p = ctx.pr(it.pr);
          if (!p) { err.push(`${at}: item ${k + 1} cites PR #${it.pr}, which was not found`); return it.label || `#${it.pr}`; }
          if (sc.merged && p.state !== 'MERGED') err.push(`${at}: the list says merged, but PR #${it.pr} is ${p.state.toLowerCase()}`);
          return it.label || p.title;
        }
        err.push(`${at}: item ${k + 1} is a string or { "pr": number, "label": "short name" }`);
        return '';
      });
    }
    if (sc.kind === 'concept') checkConcept(sc, at, err, (file, s, e) => range(at, file, s, e, 14), out);
    if (sc.kind === 'custom') req(typeof sc.draw === 'string' && sc.draw.includes('return'), 'needs "draw": a function body of (t, p, lib) that returns SVG markup for a 1920 by 1080 frame');
    return out;
  });
  return { err, commit, scenes };
}
const fmt = (v) => { const n = +v; return Number.isInteger(n) ? n.toLocaleString('en-US') : String(n); };

function checkConcept(sc, at, err, readRange, out) {
  const objs = sc.objects, ids = new Set(), groups = new Set();
  if (!Array.isArray(objs) || !objs.length) { err.push(`${at}: a concept scene needs "objects"`); return; }
  out.objects = objs.map((o, k) => {
    const oat = `${at} object ${o && o.id ? `"${o.id}"` : k + 1}`;
    if (!o || !/^[A-Za-z][\w-]{0,31}$/.test(o.id || '')) { err.push(`${oat}: needs an "id" (letters, digits, - or _)`); return o; }
    if (ids.has(o.id)) err.push(`${oat}: id is used twice`);
    ids.add(o.id);
    const need = OBJECTS[o.type];
    if (!need) { err.push(`${oat}: type must be one of ${Object.keys(OBJECTS).join(', ')}`); return o; }
    for (const f of need) if (o[f] == null) err.push(`${oat}: a ${o.type} needs "${f}"`);
    const pt = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite);
    for (const f of ['at', 'from', 'to']) if (o[f] != null && !pt(o[f])) err.push(`${oat}: "${f}" is [x, y] in units (the frame is -7.1 to 7.1 across, -4 to 4 up)`);
    if (o.type === 'array') { groups.add(o.id); if (!Array.isArray(o.values) || o.values.length > 12) err.push(`${oat}: values is a list of at most 12`); }
    if (o.type === 'plot' && !/^\s*\(?\s*x\s*\)?\s*=>/.test(o.fn || '')) err.push(`${oat}: fn is a JavaScript arrow function of x, like "x => Math.min(60, 2 ** x)"`);
    if ((o.type === 'plot' || o.type === 'bars' || o.axes != null) && !objs.slice(0, k).some((p) => p.id === o.axes && p.type === 'axes')) err.push(`${oat}: axes "${o.axes}" must be an axes object listed before it`);
    if (o.type === 'array' && o.labels != null && o.labels !== true && !(Array.isArray(o.labels) && o.labels.length === (o.values || []).length)) err.push(`${oat}: labels is true (0, 1, 2...) or one label per value`);
    if (o.type === 'code') {
      if (o.file) { const lines = readRange(o.file, o.start, o.end); return lines ? { ...o, lines } : o; }
      if (!Array.isArray(o.lines) || !o.lines.length) err.push(`${oat}: code shows a range of the repository (file, start, end) or, for an illustration, "lines"`);
    }
    return o;
  });
  const say = (sc.say || '').toLowerCase();
  (sc.actions || []).forEach((a, k) => {
    const aat = `${at} action ${k + 1}`;
    if (!ACTIONS.includes(a.do)) { err.push(`${aat}: "do" must be one of ${ACTIONS.join(', ')}`); return; }
    const base = String(a.target || '').replace(/\[\d+\]$/, '');
    if (!ids.has(a.target) && !(ids.has(base) && groups.has(base))) err.push(`${aat}: target "${a.target}" is not an object id`);
    if (typeof a.at === 'string' && !say.includes(a.at.toLowerCase())) err.push(`${aat}: at "${a.at}" is not an exact phrase from the scene's say`);
    else if (a.at != null && typeof a.at !== 'string' && !(a.at >= 0)) err.push(`${aat}: at is seconds into the scene or a phrase from its say`);
    if (a.do === 'transform' && !ids.has(a.into)) err.push(`${aat}: transform needs "into", another object's id`);
    if (a.do === 'along' && !objs.some((o) => o.id === a.plot && o.type === 'plot')) err.push(`${aat}: along needs "plot", a plot's id, and "x": [from, to]`);
    if (a.do === 'swap' && !groups.has(a.target)) err.push(`${aat}: swap works on an array, with "i" and "j"`);
    if (a.do === 'move' && !(Array.isArray(a.to) && a.to.length === 2)) err.push(`${aat}: move needs "to": [x, y]`);
    if (a.do === 'count' && (!Number.isFinite(+a.from) || !Number.isFinite(+a.to))) err.push(`${aat}: count needs "from" and "to"`);
  });
}

function defaultGh(repo, n) {
  try {
    const r = execFileSync('gh', ['pr', 'view', String(n), '--json', 'number,title,state'], { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], env: process.env });
    return JSON.parse(r);
  } catch { return null; }
}

// Seconds for each scene: its own "dur", or its kind's default, and always long enough for its narration.
export function timeline(scenes, durations = {}) {
  return scenes.map((sc) => {
    const d = durations[sc.id];
    const audio = typeof d === 'number' ? d : sc.say ? words(sc.say) / 2.6 : 0;
    const lead = sc.say ? LEAD : 0;
    const dur = Math.max(sc.dur ?? KINDS[sc.kind] ?? 3, sc.say ? lead + audio + TAIL : 0);
    return { ...sc, lead, audio: audio || dur, dur: +dur.toFixed(3) };
  });
}

// Reuse the same source and layout checks as an authored motion spec. Only
// lesson fields enter the movie, never arbitrary scenes or local media paths.
function lessonSpec(plan, index) {
  const step = plan?.steps?.[Number(index) - 1];
  if (!/^[1-9]\d*$/.test(index) || !step || !Array.isArray(step.receipts) || !step.receipts.length)
    throw new UsageError('Choose a numbered lesson step with source receipts.');
  const first = step.receipts[0];
  if (!Array.isArray(plan.repositories) || typeof first?.repository !== 'string' || !first.repository.trim())
    throw new UsageError('A lesson step needs a named source repository.');
  const repo = plan.repositories.find(r => r?.name === first.repository);
  if (!/^[0-9a-f]{40}$/.test(repo?.commit) || step.receipts.some(r => r?.repository !== first.repository))
    throw new UsageError('A video step needs one pinned repository. Split cross-repository steps before rendering.');
  if (!Number.isInteger(first.line) || first.line < 1 || typeof first.file !== 'string' || !first.file)
    throw new UsageError('Invalid lesson source location.');
  let end = first.line;
  for (const ref of step.receipts.slice(1)) {
    if (ref.file !== first.file || ref.line !== end + 1 || end - first.line >= 11) break;
    end = ref.line;
  }
  const scenes = [];
  function statement(id, eyebrow, text, tone, card) {
    if (typeof text !== 'string' || !text.trim()) throw new UsageError('Missing text for ' + id);
    const lines = [];
    for (const word of text.trim().split(/\s+/)) {
      if (!lines.length || lines.at(-1).length + word.length + 1 > (card ? 24 : 34)) lines.push(word);
      else lines[lines.length - 1] += ' ' + word;
    }
    if (lines.length > 4) throw new UsageError('Shorten the ' + id + ' to four lines or use a custom motion spec.');
    scenes.push({ id, kind: 'statement', eyebrow, lines, tone, say: text, card,
      dur: words(text) / 2.4 + (id === 'question' ? 4 : 2) });
  }
  statement('question', 'Make a prediction', step.question, 'paper');
  statement('explanation', 'Check the code', step.explanation, 'ink',
    { type: 'code', file: first.file, start: first.line, end });
  if (step.principle) statement('principle', 'The principle', step.principle, 'paper');
  if (plan.challenge && Number(index) === plan.steps.length)
    statement('challenge', 'Try it on your own', plan.challenge, 'accent');
  return { title: plan.title + ' - step ' + index, commit: repo.commit, scenes };
}

export async function motion(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, allowPositionals: true, strict: true, options: {
      json: { type: 'string' }, 'lesson-step': { type: 'string' }, repo: { type: 'string' }, music: { type: 'string' }, 'music-start': { type: 'string' }, slug: { type: 'string' }, 'check-only': { type: 'boolean' }, 'no-video': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  const { values: v, positionals } = o;
  if (v.help) return console.log(MOTION_USAGE.replace('@README@', path.join(ROOT, 'motion', 'README.md')));
  if (positionals.length !== (v.json === undefined ? 1 : 0)) throw new UsageError('Choose one spec file, - for stdin or --json <text>.');
  const input = positionals[0] ?? '-';
  const specFile = input === '-' ? path.join(process.cwd(), 'spec.json') : path.resolve(expandHome(input));
  let spec;
  try { spec = JSON.parse(v.json ?? fs.readFileSync(input === '-' ? 0 : specFile, 'utf8')); }
  catch (e) { throw new UsageError(`Cannot read the motion spec: ${e.message}`); }
  if (v['lesson-step'] !== undefined) spec = lessonSpec(spec, v['lesson-step']);
  const repo = path.resolve(expandHome(v.repo || spec.repo || '.'));
  const inRepo = tryGit(repo, 'rev-parse', '--git-dir') != null;
  const music = v.music ? path.resolve(expandHome(v.music)) : spec.music ? fromDir(path.dirname(specFile), spec.music) : null;
  if (music && !fs.existsSync(music)) throw new UsageError(`music file ${music} does not exist`);

  const checked = checkSpec(spec, { repo: inRepo ? repo : null, baseDir: path.dirname(specFile) });
  if (checked.err.length) throw new UsageError(`the spec fails ${checked.err.length} check(s):\n  - ` + checked.err.join('\n  - '));
  const slug = v.slug || String(spec.title).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48) || 'motion';
  const run = path.join(RUNS, slug);
  for (const sc of checked.scenes) if (sc.card && sc.card.type === 'clip') sc.card = { ...sc.card, ...clipFrames(sc.card) };
  const data = (durations) => ({ title: spec.title, accent: spec.accent, captions: spec.captions, scenes: timeline(checked.scenes, durations) });

  const problems = await layoutCheck(data(), { page: 'motion/motion.html' });
  if (problems.length) throw new UsageError(`the layout fails ${problems.length} check(s):\n  - ` + problems.join('\n  - '));
  if (v['check-only']) { console.log(`${spec.scenes.length} scenes pass every check`); return; }

  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'spec.json'), JSON.stringify(spec, null, 2) + '\n');
  const spoken = checked.scenes.filter((sc) => sc.say);
  const narration = path.join(run, 'narration');
  fs.rmSync(narration, { recursive: true, force: true });
  let durations = {};
  if (spoken.length) {
    console.log(`voicing ${spoken.length} scene(s) with Kokoro...`);
    durations = narrate({ scenes: spoken, pronounce: spec.pronounce || [] }, narration, path.join(CACHE, 'voice'));
  }
  const d = data(durations);
  const late = await layoutCheck(d, { page: 'motion/motion.html' });
  if (late.length) throw new UsageError(`with the narration's real timing, the layout fails:\n  - ` + late.join('\n  - '));
  if (spoken.length) writeCaptions(d, run);
  const stillsDir = path.join(run, 'stills');
  fs.rmSync(stillsDir, { recursive: true, force: true });
  const st = await stills(d, stillsDir, null, { page: 'motion/motion.html' });
  console.log(`${d.scenes.length} scenes, ${st.total.toFixed(1)} s; stills in ${stillsDir}`);
  if (v['no-video']) return;
  const out = path.join(run, 'video.mp4');
  await renderVideo(d, spoken.length ? narration : null, out, { page: 'motion/motion.html', music: music && { file: music, start: +(v['music-start'] ?? spec.musicStart ?? 0) }, log: (s) => console.log(s) });
  console.log('wrote ' + out);
}

// A path in a spec is relative to the spec's folder; `~` is the home folder.
const fromDir = (dir, p) => (p.startsWith('~') ? expandHome(p) : path.resolve(dir, p));

// A clip's frames, decoded once into the cache: the page shows one per video frame, so playback is exact.
export function clipFrames(c, cacheDir = path.join(CACHE, 'clips')) {
  const key = crypto.createHash('sha256').update(JSON.stringify([c.file, fs.statSync(c.file).mtimeMs, c.from, c.to])).digest('hex').slice(0, 16);
  const dir = path.join(cacheDir, key);
  if (!fs.existsSync(path.join(dir, 'done'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-ss', String(c.from), '-t', String(c.to - c.from), '-i', c.file, '-vf', 'fps=30,scale=1280:-2', '-q:v', '3', path.join(dir, 'f%04d.jpg')]);
    fs.writeFileSync(path.join(dir, 'done'), '');
  }
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.jpg')).sort();
  const [width, height] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(dir, files[0])], { encoding: 'utf8' }).trim().split(',').map(Number);
  return { frames: files.map((f) => pathToFileURL(path.join(dir, f)).href), width, height };
}

function writeCaptions(d, run) {
  const stamp = (s) => { const ms = Math.round(s * 1000); return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  const cues = [];
  let t = 0;
  for (const sc of d.scenes) {
    if (sc.say) {
      const ss = sc.say.match(/[^.!?]+[.!?]+["')]*|[^.!?]+$/g) || [sc.say];
      let acc = 0;
      for (const s of ss) {
        const a = t + sc.lead + sc.audio * acc / sc.say.length; acc += s.length;
        const b = t + sc.lead + sc.audio * acc / sc.say.length;
        cues.push(`${cues.length + 1}\n${stamp(a)} --> ${stamp(b)}\n${s.trim()}\n`);
      }
    }
    t += sc.dur;
  }
  fs.writeFileSync(path.join(run, 'captions.srt'), cues.join('\n'));
}
