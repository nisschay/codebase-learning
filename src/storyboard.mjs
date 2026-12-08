// A storyboard is what Claude writes: scenes, each with narration, a visual and code ranges.
// This module reads the code it points at, checks it, and turns it into what the player draws.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { words, fixIds, displayVisual } from './text.mjs';
import { STYLES } from './learning.mjs';

export const THINK = 4; // seconds of silence between a question and its reveal
const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'ignore'] });

// ---------- the code a storyboard points at ----------
const files = new Map();
function readAt(repo, commit, file) {
  const k = commit + ':' + file;
  if (!files.has(k)) {
    // A folder of notes is plain files on disk, named 'dir:<path>'.
    const read = commit.startsWith('dir:') ? () => fs.readFileSync(path.join(commit.slice(4), file), 'utf8') : () => git(repo, 'show', k);
    try { files.set(k, read().split('\n')); } catch { files.set(k, null); }
  }
  return files.get(k);
}

// Storyboards about a PR, changes, history or an incident name files by folder (base/, pr-N/, repo/, notes/ ...).
// Each folder is one commit, or a folder of notes; a plain codebase storyboard has no folders.
export function locate(sb, file) {
  const [head, ...rest] = file.split('/');
  if (sb.trees && rest.length && sb.trees[head]) return { tree: head, commit: sb.trees[head], file: rest.join('/') };
  return { tree: null, commit: sb.commit, file };
}
export const readRef = (repo, sb, ref) => { const l = locate(sb, ref); return readAt(repo, l.commit, l.file); };

// Lines to highlight: what a folder's change added (compared with its parent), or for base/ what was later removed.
const diffs = new Map();
export function marked(repo, sb, ref) {
  const l = locate(sb, ref);
  const none = { kind: null, lines: [], created: false };
  if (!l.tree) return none;
  let from, to, side, kind;
  if (sb.parents && sb.parents[l.tree]) [from, to, side, kind] = [sb.parents[l.tree], l.commit, 'new', 'add'];
  else if (l.tree === 'base' && sb.trees.repo) [from, to, side, kind] = [sb.trees.base, sb.trees.repo, 'old', 'del'];
  else return none;
  const k = [from, to, l.file].join(':');
  if (!diffs.has(k)) {
    let out = '';
    try { out = git(repo, 'diff', '-U0', '--no-color', from, to, '--', l.file); } catch { /* no diff: nothing to mark */ }
    const set = [];
    for (const m of out.matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)) {
      const [start, count] = side === 'old' ? [+m[1], m[2] === undefined ? 1 : +m[2]] : [+m[3], m[4] === undefined ? 1 : +m[4]];
      for (let j = 0; j < count; j++) set.push(start + j);
    }
    // A file the change creates is all new: say so once instead of tinting every line.
    let created = false;
    if (kind === 'add') try { git(repo, 'cat-file', '-e', `${from}:${l.file}`); } catch { created = true; }
    diffs.set(k, { set, created });
  }
  return { kind, lines: diffs.get(k).set, created: diffs.get(k).created };
}

// ---------- quizzes ----------
// Models put the right answer in the middle. Spread right answers over the positions, the same way every time.
const POSITIONS = [0, 2, 1, 2, 0, 1, 1, 0, 2];
export function balanceQuiz(sb) {
  let k = 0;
  for (const sc of sb.scenes) {
    const v = sc.visual;
    if (v.kind !== 'question' || !v.items || v.items.length < 2 || !v.correct) continue;
    const n = v.items.length, right = v.items[v.correct - 1], others = v.items.filter((_, i) => i !== v.correct - 1);
    const target = POSITIONS[k++ % POSITIONS.length] % n;
    v.items = [...others.slice(0, target), right, ...others.slice(target)];
    v.correct = target + 1;
  }
  return sb;
}

// ---------- checks that need no browser ----------
// `limits` comes from the viewer's chosen depth and audience (learning.mjs).
export const DEFAULT_LIMITS = { words: [12, 52], codeLines: 16, codeOptional: false };

// Runs logged by `learn-code trace` while the storyboard was written (LEARN_CODE_TRACE_LOG), by id.
export function loadRuns(dir) {
  const runs = {};
  try { for (const f of fs.readdirSync(dir)) if (/^t\d+\.json$/.test(f)) { const r = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); runs[r.id] = r; } } catch { /* no runs */ }
  return runs;
}
const squash = (t) => String(t).replace(/\s+/g, ' ').trim();
const sameFile = (a, b) => a === b || a.endsWith('/' + b) || b.endsWith('/' + a);
// The text a values item shows: what probe `probe` printed the `hit`-th time in its run, read from the log.
const printed = (r, it) => r.hits.filter((h) => h.probe === it.probe)[it.hit - 1]?.value;

// A scene that shows evidence must show what its run really did: every value printed, every test result as it was.
function checkEvidence(sc, at, runs, err) {
  const v = sc.visual, r = v.trace && runs[v.trace];
  const cuts = sc.code.filter((c) => c.cut);
  if (!['values', 'verdict'].includes(v.kind)) { if (cuts.length) err.push(`${at}: only a verdict scene can show lines as cut`); return; }
  if (!v.trace) { err.push(`${at}: a ${v.kind} scene needs \`trace\`, the id of the learn-code trace run it shows`); return; }
  if (!r) { err.push(`${at}: no run "${v.trace}" was logged; run learn-code trace and cite the id it prints (${Object.keys(runs).join(', ') || 'none so far'})`); return; }
  if (v.kind === 'values') {
    if ((v.items || []).length < 2) err.push(`${at}: values visual needs 2 to 4 items`);
    const counts = r.ops.filter((o) => o.kind === 'probe').map((_, n) => `probe ${n + 1} printed ${r.hits.filter((h) => h.probe === n + 1).length} times`).join(', ') || 'it had no probes';
    for (const it of v.items || []) if (!printed(r, it)) err.push(`${at}: values item "${it.label}" cites probe ${it.probe} #${it.hit}, which run ${r.id} never printed (${counts})`);
    if (cuts.length) err.push(`${at}: only a verdict scene can show lines as cut`);
    return;
  }
  if (!r.before) { err.push(`${at}: run ${r.id} has no baseline; a verdict needs learn-code trace ... --baseline`); return; }
  const deleted = r.ops.filter((o) => o.kind === 'edit' && o.code === '');
  if (!deleted.length) err.push(`${at}: run ${r.id} deleted no lines (--edit '<file>:<start>-<end>=')`);
  const newly = r.result.failed.filter((t) => !r.before.failed.includes(t));
  const ok = (x) => x.code === 0 && !x.timedOut;
  if (!ok(r.before)) err.push(`${at}: run ${r.id} already fails as committed, so it shows nothing about the deleted lines; pick a command that passes`);
  const fails = !ok(r.result) || newly.length > 0;
  if (!!v.fails !== fails) err.push(`${at}: run ${r.id} ${fails ? 'fails' : 'passes'} with the lines deleted, so fails must be ${fails}`);
  for (const t of v.failing || []) if (!newly.some((n) => n.includes(t) || t.includes(n)) && !r.result.tail.includes(t) && !(r.result.failLines || []).some((l) => l.includes(t))) err.push(`${at}: "${t}" is not a test that failed in run ${r.id} (${newly.slice(0, 3).join(', ') || 'none failed only with the change'})`);
  // A count is held to the output with its word ("2 failed"), so a number that appears elsewhere does not pass.
  for (const [k, x] of [['before', r.before], ['after', r.result]]) for (const c of String(v[k] || '').match(/\d+\s+\w+/g) || []) if (!squash(x.tail).toLowerCase().includes(squash(c).toLowerCase())) err.push(`${at}: ${k} says "${c}", which is not in run ${r.id}'s output`);
  for (const c of cuts) if (!deleted.some((o) => sameFile(o.file, c.file) && o.start === c.start && o.end === c.end)) err.push(`${at}: ${c.file}:${c.start}-${c.end} is shown as cut but run ${r.id} did not delete exactly those lines`);
  if (!cuts.length) err.push(`${at}: show the deleted lines as a code range with cut true`);
}

export function validate(sb, repo, limits = DEFAULT_LIMITS, runs = {}) {
  const err = [];
  const ids = sb.stations.map((s) => s.id);
  if (new Set(ids).size !== ids.length) err.push('station ids must be unique');
  if (sb.branch && (!ids.includes(sb.branch.from) || !ids.includes(sb.branch.to))) err.push('branch.from and branch.to must be station ids');
  else if (sb.branch && ids.indexOf(sb.branch.to) >= ids.indexOf(sb.branch.from)) err.push('branch must go from a later station back to an earlier one');
  const sceneIds = sb.scenes.map((s) => s.id);
  if (new Set(sceneIds).size !== sceneIds.length) err.push('scene ids must be unique');
  sb.scenes.forEach((sc, i) => {
    const edge = i === 0 || i === sb.scenes.length - 1;
    const at = `scene "${sc.id}"`;
    const v = sc.visual, kind = v.kind, teaching = !['title', 'summary', 'chapter', 'question'].includes(kind);
    if (edge && sc.station !== null) err.push(`${at}: first and last scenes have station null`);
    if (!edge) {
      if (!ids.includes(sc.station)) err.push(`${at}: station "${sc.station}" is not in stations`);
      if (teaching && !sc.code.length && !limits.codeOptional) err.push(`${at}: needs at least one code range`);
      if (teaching && !sc.code.length && limits.codeOptional && !sc.aside) err.push(`${at}: has no code, so it needs an aside`);
    }
    // These kinds draw a card where the code card goes, so code would cover them.
    if (!teaching && sc.code.length) err.push(`${at}: ${kind} scenes show no code; move the ranges to a teaching scene`);
    if (kind === 'question' && !sc.reveal) err.push(`${at}: question scenes need a reveal`);
    if (sc.reveal && kind !== 'question') err.push(`${at}: only question scenes have a reveal`);
    if (kind === 'question' && /\b(option|choice|answer)\s+[A-D]\b|\b[A-D]\)|\(\s*[A-D]\s*\)/i.test(sc.say + ' ' + (sc.reveal || ''))) {
      err.push(`${at}: narration names a choice by its letter; choices get shuffled, so name the answer itself`);
    }
    if (i === 0 && kind !== 'title') err.push(`${at}: first scene uses visual kind "title"`);
    if (i === sb.scenes.length - 1 && kind !== 'summary') err.push(`${at}: last scene uses visual kind "summary"`);
    const n = words(sc.say), [lo, hi] = kind === 'chapter' || kind === 'question' ? [8, 45] : limits.words;
    if (n < lo || n > hi) err.push(`${at}: narration is ${n} words, keep it between ${lo} and ${hi}`);
    for (const text of [sc.say, sc.reveal].filter(Boolean)) {
      if (/[_`/\\{}[\]<>]|\b[a-z]+[A-Z]\w*\b|\b\w+\.\w+\(/.test(text)) err.push(`${at}: narration has code-like text a voice can't say: write it as plain words`);
      for (const s of text.match(/[^.!?]+[.!?]*/g) || []) if (words(s) > 26) err.push(`${at}: sentence "${s.trim().slice(0, 50)}..." is ${words(s)} words, keep sentences under 22`);
    }
    let rows = 0;
    sc.code.forEach(({ file, start, end }, k) => {
      const lines = readRef(repo, sb, file);
      if (!lines) {
        err.push(sb.trees ? `${at}: file "${file}" does not exist; start it with a folder (${Object.keys(sb.trees).join(', ')}) and use a file that is in it` : `${at}: file "${file}" does not exist at ${sb.commit}`);
        return;
      }
      // A file ending in a newline splits into one extra empty string.
      const count = lines.at(-1) === '' ? lines.length - 1 : lines.length;
      if (start < 1 || end < start || end > count) { err.push(`${at}: ${file}:${start}-${end} is out of range (file has ${count} lines)`); return; }
      if (sc.code.slice(0, k).some((p) => p.file === file && start <= p.end)) err.push(`${at}: ranges in ${file} overlap or are out of order`);
      if (lines.slice(start - 1, end).every((l) => !l.trim())) err.push(`${at}: ${file}:${start}-${end} is blank`);
      rows += end - start + 1;
    });
    if (rows > limits.codeLines) err.push(`${at}: shows ${rows} lines of code, keep it to ${limits.codeLines - 2}`);
    const say = sc.say.toLowerCase();
    const cue = (c, what) => { if (c && !say.includes(c.toLowerCase())) err.push(`${at}: ${what} "${c}" is not an exact phrase from its say`); };
    (v.items || []).forEach((it, k) => cue(it.cue, `items[${k}].cue`));
    (v.rowCues || []).forEach((c, k) => cue(c, `rowCues[${k}]`));
    ['chipCue', 'changeCue', 'dropCue', 'linesCue', 'beforeCue', 'afterCue', 'verdictCue'].forEach((k) => cue(v[k], k));
    const need = (ok, msg) => { if (!ok) err.push(`${at}: ${kind} visual ${msg}`); };
    if (['checklist', 'steps', 'summary', 'flow'].includes(kind)) need((v.items || []).length >= 2, 'needs 2 to 4 items');
    if (kind === 'flow' && v.drop) need(v.drop <= (v.items || []).length, 'drop must point at one of its items');
    if (kind === 'table') need((v.columns || []).length >= 2 && (v.rows || []).length >= 1 && v.rows.every((r) => r.length === v.columns.length), 'needs 2 or 3 columns and rows of the same length');
    if (kind === 'status') need(v.subject && v.from && v.to, 'needs subject, from and to');
    if (kind === 'stream') need((v.lines || []).length >= 2, 'needs 2 to 6 lines');
    if (kind === 'compare') need((v.columns || []).length === 2 && (v.rows || []).length >= 2 && v.rows.every((r) => r.length === 2), 'needs 2 columns and 2 to 4 rows of pairs');
    checkEvidence(sc, at, runs, err);
    if (kind === 'question') need(v.prompt && (!v.items || !v.items.length || (v.correct >= 1 && v.correct <= v.items.length)), 'needs a prompt, and a correct index when it has choices');
  });
  for (const [kind, n] of Object.entries(limits.needs || {})) {
    const have = sb.scenes.filter((sc) => sc.visual.kind === kind).length;
    if (have < n) err.push(`this style needs at least ${n} ${kind} scene${n > 1 ? 's' : ''} showing a real run; there ${have === 1 ? 'is' : 'are'} ${have}`);
  }
  return err;
}

// ---------- what the player needs: excerpts, display text and timing ----------
const WORDS_PER_SECOND = 2.6; // only used before the voice exists, to estimate timing for layout checks
// A values item is a reference: probe `probe` of run `trace`, the `hit`-th time it printed. Its text comes from the
// log, and so does what it is: one probe is one expression at one line, so the same probe in the same run is the
// same thing at a later moment. When an earlier scene showed that probe at another moment with other text, the item
// gets `was`, and the video shows the change. Labels and text play no part in deciding it.
function withValues(scenes, i, runs) {
  const v = scenes[i].visual;
  if (!v || v.kind !== 'values') return v;
  const r = runs[v.trace];
  const items = (v.items || []).map((it) => ({ ...it, value: r ? printed(r, it) ?? '' : '', of: r ? r.hits.filter((h) => h.probe === it.probe).length : 0 }));
  const earlier = (it) => { for (let j = i - 1; j >= 0; j--) { const pv = scenes[j].visual; const m = pv && pv.kind === 'values' && pv.trace === v.trace && (pv.items || []).find((x) => x.probe === it.probe); if (m) return m; } return null; };
  return { ...v, items: items.map((it) => { const e = earlier(it), was = e && e.hit !== it.hit && printed(r, e); return was && was !== it.value ? { ...it, was } : it; }) };
}

// The style picks the player's look; a scene that shows a run gets the command it ran, and the lines its probes
// printed at are marked as breakpoints in its code.
export function prepare(sb, repo, durations = {}, runs = {}) {
  const n = sb.scenes.length;
  return {
    ...sb,
    look: STYLES[sb.brief?.style]?.look || 'tour',
    scenes: sb.scenes.map((sc, i) => {
      const r = sc.visual && runs[sc.visual.trace];
      const probes = r ? r.ops.filter((o) => o.kind === 'probe') : [];
      const ex = sc.code.map(({ file, start, end, cut }) => {
        const l = locate(sb, file), m = cut ? { kind: 'del', lines: Array.from({ length: end - start + 1 }, (_, j) => start + j), created: false } : marked(repo, sb, file), set = new Set(m.lines);
        const tag = cut ? 'deleted in the run' : !l.tree ? null : (sb.tags && sb.tags[l.tree]) || (l.tree === 'base' ? 'before' : l.tree === 'repo' ? 'unchanged' : '#' + l.tree.replace(/^pr-/, ''));
        const lines = (readRef(repo, sb, file) || []).slice(start - 1, end);
        return { file: l.file, start, tag, kind: m.kind, created: m.created, marks: lines.map((_, j) => set.has(start + j)), bp: lines.map((_, j) => probes.some((o) => sameFile(o.file, file) && o.start === start + j)), lines };
      });
      // Drop the indentation every shown line shares.
      const ind = ex.flatMap((e) => e.lines.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].replace(/\t/g, '    ').length));
      const cut = ind.length ? Math.min(...ind) : 0;
      const d = durations[sc.id];
      const est = (words(sc.say) + (sc.reveal ? words(sc.reveal) : 0)) / WORDS_PER_SECOND + (sc.reveal ? THINK : 0);
      const audio = typeof d === 'number' ? d : d ? d.audio : est;
      const sayEnd = d && d.sayEnd ? d.sayEnd / audio : sc.reveal ? words(sc.say) / WORDS_PER_SECOND / audio : 1;
      const revealAt = d && d.revealAt ? d.revealAt / audio : sc.reveal ? sayEnd + THINK / audio : 1;
      const lead = i === 0 ? 2.4 : 0.7;
      return {
        ...sc,
        title: fixIds(sc.title), say: fixIds(sc.say), reveal: sc.reveal && fixIds(sc.reveal), aside: sc.aside && fixIds(sc.aside), visual: { ...displayVisual(withValues(sb.scenes, i, runs)), ...(r ? { cmd: r.cmd } : {}) },
        excerpt: ex.map((e) => ({ ...e, lines: e.lines.map((l) => l.replace(/\t/g, '    ').slice(cut)) })),
        audio, sayEnd, revealAt, lead, dur: lead + audio + (i === n - 1 ? 2.5 : 0.9),
      };
    }),
  };
}
