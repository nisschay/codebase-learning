// Per-learner progress, outside the repo so nothing personal is committed:
//   $LEARN_CODE_HOME/progress/<repo folder>-<first commit>/<learner>.json   (LEARN_CODE_HOME defaults to ~/.learn-code)
// keyed by the repository's first commit (the same across clones) and `git config user.name`.
// It holds the calibration checks that close a session (confidence against score), the areas the learner rated and
// the break-it drills they finished. Confidence c (1 to 5) is read as an expected score of (c - 1) / 4.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { HOME } from '../paths.mjs';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { table, plural } from './md.mjs';
import { drillRows, DRILL_HEADERS } from './drill.mjs';

export const today = () => new Date().toISOString().slice(0, 10);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'learner';

// The folder is named "<repo folder>-<first commit>" to be readable, but found by the first commit alone, so a clone in
// a folder with another name finds the same progress.
function progressFile(repo, learner = repo.learner()) {
  const base = path.join(HOME, 'progress'), id = repo.identity();
  let dir = `${slug(path.basename(repo.root))}-${id}`;
  try { dir = fs.readdirSync(base).find((d) => d.endsWith(`-${id}`)) || dir; } catch { /* no progress yet */ }
  return path.join(base, dir, `${slug(learner)}.json`);
}

export function loadProgress(repo, learner) {
  const file = progressFile(repo, learner);
  let data = {};
  try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* none yet */ }
  return { file, data: { repo: path.basename(repo.root), learner: learner || repo.learner(), sessions: [], ...data } };
}

export function saveProgress({ file, data }) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = file + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n');
  fs.renameSync(tmp, file);
}

// Confidence against score over the last 20 calibration checks.
function describeCalibration(sessions) {
  const recent = sessions.slice(-20);
  if (!recent.length) return 'No calibration checks recorded yet.';
  const pct = (f) => Math.round(100 * recent.reduce((n, x) => n + f(x), 0) / recent.length);
  const confidence = pct((x) => (x.confidence - 1) / 4), score = pct((x) => x.score);
  const gap = confidence - score;
  const label = gap > 15 ? 'more confident than their answers show' : gap < -15 ? 'less confident than their answers show' : 'about as confident as their answers show';
  return `Over the last ${plural(recent.length, 'check')}: confidence ${confidence}% against a score of ${score}%, ${label}.`;
}

// The old one-line-per-session log the skill wrote before the CLI kept JSON; still read so history is not lost.
function legacySessions(repo, learner) {
  const file = path.join(HOME, 'progress', `${path.basename(repo.root)}.md`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => /^(\d{4}-\d\d-\d\d) \| (.+?) \| (.+?) \| confidence (\d)\/5 \| score (\d+)\/(\d+) \| weakest: (.*)$/.exec(l))
    .filter((m) => m && m[2] === learner).map((m) => ({ date: m[1], part: m[3], confidence: +m[4], score: +m[5] / +m[6], raw: `${m[5]}/${m[6]}`, weakest: m[7], legacy: true }));
}

const PROGRESS_USAGE = `usage: learn-code progress [--repo .] [--learner <name>]
       learn-code progress revisit [--repo .] [--learner <name>]
       learn-code progress note "<what clicked and what to try next>" [--repo .] [--learner <name>]
       learn-code progress add --part "<part of the code>" --confidence <1-5> --score <right>/<asked> --weakest "<point>" [--at <file:line>]
  Shows (or records) this learner's calibration checks, area ratings and drills for this repository. Kept in
  ${path.join(HOME, 'progress')} (never in the repo), keyed by the repository and git config user.name.`;

export async function progressCommand(argv) {
  const revisit = argv[0] === 'revisit';
  const note = argv[0] === 'note';
  if (note && (!argv[1]?.trim() || argv[1].startsWith('-'))) throw new UsageError('progress note needs a quoted note');
  const add = argv[0] === 'add';
  let o;
  try { o = parseArgs({ args: note ? argv.slice(2) : (add || revisit) ? argv.slice(1) : argv, strict: true, options: { repo: { type: 'string' }, learner: { type: 'string' }, part: { type: 'string' }, confidence: { type: 'string' }, score: { type: 'string' }, weakest: { type: 'string' }, at: { type: 'string' }, help: { type: 'boolean', short: 'h' } } }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help) return console.log(PROGRESS_USAGE);
  const repo = openRepo(o.repo || '.');
  const learner = o.learner || repo.learner();
  const p = loadProgress(repo, learner);

  const md = p.file.slice(0, -5) + '.md';
  if (revisit) {
    const notes = fs.existsSync(md) ? fs.readFileSync(md, 'utf8').trim().split('\n').filter(Boolean).slice(-5) : [];
    const weak = p.data.sessions.filter(s => s.weakest).slice(-3);
    if (!notes.length && !weak.length) return console.log('No saved learning yet. Ask for a lesson, then save what clicked with learn-code progress note.');
    return console.log(['# Revisit what you learned', '', 'Current commit: ' + repo.commit,
      'These are past observations. Recheck the current code before using them.', '',
      ...notes, ...weak.map(s => `- ${s.date}: ${s.part} - revisit ${s.weakest}`), '',
      'Agent: choose one relevant topic. Ask the learner to explain it from memory before showing the old explanation. Verify against the current code, then try a different boundary or failure. Save a new note only if asked.',
    ].join('\n'));
  }
  if (note) {
    fs.mkdirSync(path.dirname(md), { recursive: true });
    fs.appendFileSync(md, `- ${today()} (${repo.short}) ${argv[1].replace(/\s+/g, ' ').trim()}\n`, { mode: 0o600 });
    return console.log('Saved in ' + md);
  }
  if (add) {
    const confidence = Number(o.confidence);
    const m = /^(\d+)\/(\d+)$/.exec(o.score || '');
    if (!o.part || !(Number.isInteger(confidence) && confidence >= 1 && confidence <= 5) || !m || +m[2] === 0 || +m[1] > +m[2]) throw new UsageError('progress add needs --part, --confidence (a whole number from 1 to 5) and --score <right>/<asked>');
    p.data.sessions.push({ date: today(), part: o.part, confidence, score: +m[1] / +m[2], raw: o.score, weakest: o.weakest || '', at: o.at || '' });
    saveProgress(p);
    console.log(`Recorded for ${learner}: ${o.part}, confidence ${confidence}/5, score ${o.score}.\n${describeCalibration(p.data.sessions)}\nSaved in ${p.file}`);
    return;
  }

  const sessions = [...legacySessions(repo, learner), ...p.data.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const out = [`# Progress: ${learner} in ${path.basename(repo.root)}`, '', describeCalibration(sessions), ''];
  if (sessions.length) {
    out.push('## Calibration checks', '', table(['date', 'part', 'confidence', 'score', 'weakest point'], sessions.slice(-12).map((s) => [s.date, s.part, `${s.confidence}/5`, s.raw || `${Math.round(s.score * 100)}%`, `${s.weakest}${s.at ? ` (${s.at})` : ''}`])), '');
  }
  const drills = p.data.drills || [], areas = p.data.areas;
  if (areas?.ratings) {
    const by = (k) => Object.entries(areas.ratings).filter(([, r]) => r === k).map(([id]) => areas.names?.[id] || id);
    out.push('## Areas they rated', '', `On ${areas.date}: knows ${by('know').join(', ') || 'none'}; fuzzy on ${by('fuzzy').join(', ') || 'none'}; new to ${by('unknown').join(', ') || 'none'}. \`learn-code areas\` shows where to start.`, '');
  }
  if (drills.length) out.push('## Break-it drills', '', table(DRILL_HEADERS, drillRows(drills.slice(-10))), '');
  if (fs.existsSync(md)) out.push('## Personal notes', '', fs.readFileSync(md, 'utf8').trim().split('\n').slice(-10).join('\n'), '', 'Notes in ' + md);
  else if (!sessions.length && !drills.length && !areas) out.push('Nothing recorded yet. After a calibration check: `learn-code progress add --part ... --confidence N --score R/A --weakest "..."`.');
  out.push(`Stored in ${p.file}`);
  console.log(out.join('\n'));
}
