// Per-learner progress, outside the repo so nothing personal is committed:
//   $LEARN_CODE_HOME/progress/<repo folder>-<first commit>/<learner>.json   (LEARN_CODE_HOME defaults to ~/.learn-code)
// keyed by the repository's first commit (the same across clones) and `git config user.name`.
//
// Spacing rule (Leitner boxes). Each question sits in box 1 to 5; box n is due again after INTERVALS[n] days.
//   score >= 0.8 (right):        up one box (at most 5)
//   0.5 <= score < 0.8 (partly): stays in its box
//   score < 0.5 (wrong):         back to box 1; with confidence 4 or 5 it is "confidently wrong" and comes first
// New questions (never answered) are due at once, a few per session.
//
// Calibration is the gap between confidence and score: confidence c (1 to 5) is read as an expected score of
// (c - 1) / 4, and the gap is the mean of (expected - actual) over recent answers and session checks. Above +0.15 is
// overconfident, below -0.15 underconfident; spaced reviews should go to the overconfident parts first.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { HOME } from '../paths.mjs';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { table, plural } from './md.mjs';
import { drillRows, DRILL_HEADERS } from './drill.mjs';

export const INTERVALS = [0, 1, 3, 7, 16, 35];
const DAY = 864e5;

export const today = () => new Date().toISOString().slice(0, 10);
export const addDays = (date, n) => new Date(new Date(date + 'T00:00:00Z').getTime() + n * DAY).toISOString().slice(0, 10);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'learner';

// The folder is named "<repo folder>-<first commit>" to be readable, but found by the first commit alone, so a clone in
// a folder with another name finds the same progress.
export function progressFile(repo, learner = repo.learner()) {
  const base = path.join(HOME, 'progress'), id = repo.identity();
  let dir = `${slug(path.basename(repo.root))}-${id}`;
  try { dir = fs.readdirSync(base).find((d) => d.endsWith(`-${id}`)) || dir; } catch { /* no progress yet */ }
  return path.join(base, dir, `${slug(learner)}.json`);
}

export function loadProgress(repo, learner) {
  const file = progressFile(repo, learner);
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  return { file, data: { repo: path.basename(repo.root), learner: learner || repo.learner(), questions: {}, sessions: [], ...data } };
}

export function saveProgress({ file, data }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

// The next state of one question after an answer.
export function schedule(prev, { score, confidence, date = today() }) {
  const box = prev?.box || 1;
  const next = score >= 0.8 ? Math.min(5, (prev ? box : 0) + 1) : score >= 0.5 ? Math.max(1, box) : 1;
  const confidentlyWrong = score < 0.5 && confidence >= 4;
  return { box: next, due: addDays(date, INTERVALS[next]), confidentlyWrong, history: [...(prev?.history || []), { date, score, confidence }].slice(-50) };
}

export const expected = (confidence) => (confidence - 1) / 4;

// Recent answers and session checks as { date, expected, score } (score 0 to 1), oldest first.
export function calibrationPoints(data) {
  const pts = [];
  for (const q of Object.values(data.questions || {})) for (const h of q.history || []) pts.push({ date: h.date, expected: expected(h.confidence), score: h.score });
  for (const s of data.sessions || []) pts.push({ date: s.date, expected: expected(s.confidence), score: s.score });
  return pts.sort((a, b) => a.date.localeCompare(b.date));
}

export function calibration(points) {
  if (!points.length) return null;
  const gap = (ps) => ps.reduce((n, p) => n + p.expected - p.score, 0) / ps.length;
  const recent = points.slice(-20);
  const g = gap(recent);
  const label = g > 0.15 ? 'overconfident' : g < -0.15 ? 'underconfident' : 'well calibrated';
  const half = Math.floor(recent.length / 2);
  const trend = recent.length >= 6 ? gap(recent.slice(half)) - gap(recent.slice(0, half)) : null;
  return { n: recent.length, gap: Math.round(g * 100) / 100, label, trend: trend === null ? null : Math.round(trend * 100) / 100,
    confidence: Math.round(100 * recent.reduce((n, p) => n + p.expected, 0) / recent.length), score: Math.round(100 * recent.reduce((n, p) => n + p.score, 0) / recent.length) };
}

export function describeCalibration(c) {
  if (!c) return 'No answers recorded yet, so calibration is unknown.';
  const trend = c.trend === null ? '' : Math.abs(c.trend) < 0.05 ? ' The gap is steady.' : c.trend < 0 ? ' The gap is shrinking.' : ' The gap is growing.';
  return `Over the last ${plural(c.n, 'answer')}: confidence ${c.confidence}% against a score of ${c.score}% (gap ${c.gap > 0 ? '+' : ''}${c.gap}): ${c.label}.${trend}`;
}

// The old one-line-per-session log the skill wrote before the CLI kept JSON; still read so history is not lost.
function legacySessions(repo, learner) {
  const file = path.join(HOME, 'progress', `${path.basename(repo.root)}.md`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => /^(\d{4}-\d\d-\d\d) \| (.+?) \| (.+?) \| confidence (\d)\/5 \| score (\d+)\/(\d+) \| weakest: (.*)$/.exec(l))
    .filter((m) => m && m[2] === learner).map((m) => ({ date: m[1], part: m[3], confidence: +m[4], score: +m[5] / +m[6], raw: `${m[5]}/${m[6]}`, weakest: m[7], legacy: true }));
}

export const PROGRESS_USAGE = `usage: learn-code progress [--repo .] [--learner <name>]
       learn-code progress add --part "<part of the code>" --confidence <1-5> --score <right>/<asked> --weakest "<point>" [--at <file:line>]
  Shows (or records) this learner's calibration checks and question history for the repository. Kept in
  ${path.join(HOME, 'progress')} (never in the repo), keyed by the repository and git config user.name.`;

export async function progressCommand(argv) {
  const add = argv[0] === 'add';
  let o;
  try { o = parseArgs({ args: add ? argv.slice(1) : argv, strict: true, options: { repo: { type: 'string' }, learner: { type: 'string' }, part: { type: 'string' }, confidence: { type: 'string' }, score: { type: 'string' }, weakest: { type: 'string' }, at: { type: 'string' }, help: { type: 'boolean', short: 'h' } } }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help) return console.log(PROGRESS_USAGE);
  const repo = openRepo(o.repo || '.');
  const learner = o.learner || repo.learner();
  const p = loadProgress(repo, learner);

  if (add) {
    const confidence = Number(o.confidence);
    const m = /^(\d+)\/(\d+)$/.exec(o.score || '');
    if (!o.part || !(confidence >= 1 && confidence <= 5) || !m || +m[2] === 0 || +m[1] > +m[2]) throw new UsageError('progress add needs --part, --confidence 1-5 and --score <right>/<asked>');
    p.data.sessions.push({ date: today(), part: o.part, confidence, score: +m[1] / +m[2], raw: o.score, weakest: o.weakest || '', at: o.at || '' });
    saveProgress(p);
    const c = calibration(calibrationPoints(p.data));
    console.log(`Recorded for ${learner}: ${o.part}, confidence ${confidence}/5, score ${o.score}.\n${describeCalibration(c)}\nSaved in ${p.file}`);
    return;
  }

  const sessions = [...legacySessions(repo, learner), ...p.data.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const all = { ...p.data, sessions };
  const out = [`# Progress: ${learner} in ${path.basename(repo.root)}`, '', describeCalibration(calibration(calibrationPoints(all))), ''];
  if (sessions.length) {
    out.push('## Calibration checks', '', table(['date', 'part', 'confidence', 'score', 'weakest point'], sessions.slice(-12).map((s) => [s.date, s.part, `${s.confidence}/5`, s.raw || `${Math.round(s.score * 100)}%`, `${s.weakest}${s.at ? ` (${s.at})` : ''}`])), '');
  }
  const qs = Object.entries(p.data.questions);
  if (qs.length) {
    const t = today();
    out.push('## Bank questions', '', `${plural(qs.length, 'question')} answered; ${qs.filter(([, q]) => q.due <= t).length} due now (run \`learn-code bank due\`).`, '',
      table(['question', 'box', 'due', 'last score', 'last confidence'], qs.sort((a, b) => a[1].due.localeCompare(b[1].due)).slice(0, 15).map(([id, q]) => [id, q.box, q.due, q.history.at(-1).score, `${q.history.at(-1).confidence}/5`])), '');
  }
  const drills = p.data.drills || [], asks = (p.data.asks || []).filter((a) => a.status === 'open'), areas = p.data.areas;
  if (areas?.ratings) {
    const by = (k) => Object.entries(areas.ratings).filter(([, r]) => r === k).map(([id]) => areas.names?.[id] || id);
    out.push('## Areas they rated', '', `On ${areas.date}: knows ${by('know').join(', ') || 'none'}; fuzzy on ${by('fuzzy').join(', ') || 'none'}; new to ${by('unknown').join(', ') || 'none'}. \`learn-code areas\` shows where to start.`, '');
  }
  if (drills.length) out.push('## Break-it drills', '', table(DRILL_HEADERS, drillRows(drills.slice(-10))), '');
  if (asks.length) out.push('## Questions saved for people', '', `${plural(asks.length, 'open question')}: \`learn-code who asks\` groups them by person, with messages ready to send.`, '');
  if (!sessions.length && !qs.length && !drills.length && !asks.length && !areas) out.push('Nothing recorded yet. After a calibration check: `learn-code progress add --part ... --confidence N --score R/A --weakest "..."`.');
  out.push(`Stored in ${p.file}`);
  console.log(out.join('\n'));
}
