// Per-learner progress, outside the repo so nothing personal is committed:
//   $LEARN_CODE_HOME/progress/<repo folder>-<first commit>/<learner>.json   (LEARN_CODE_HOME defaults to ~/.learn-code)
// keyed by the repository's first commit (the same across clones) and `git config user.name`.
// It holds the calibration checks that close a session (confidence against score), the areas the learner rated and
// the drills they tried. Keep self-ratings on their original scale.
import { assess, diagnosis, recommend, reviews } from './coaching.mjs';
import { createHash } from 'node:crypto';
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
export function loadProgress(repo, learner = repo.learner()) {
  const base = path.join(HOME, 'progress'), id = repo.identity();
  let dir = `${slug(path.basename(repo.root))}-${id}`;
  try { dir = fs.readdirSync(base).find((d) => d.endsWith(`-${id}`)) || dir; } catch { /* no progress yet */ }
  // A display name is not a unique slug. Only reuse an old file if its saved
  // owner matches. A Markdown file alone cannot establish who wrote the notes.
  const name = slug(learner).slice(0, 80);
  const key = createHash('sha256').update(learner).digest('hex').slice(0, 16);
  const legacy = path.join(base, dir, name + '.json');
  const current = path.join(base, dir, name + '.' + key + '.json');
  const empty = { repo: path.basename(repo.root), learner, sessions: [] };
  for (const file of [current, legacy]) {
    if (!fs.existsSync(file)) continue;
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); }
    catch { throw new UsageError('Cannot read saved progress. Repair or back up ' + file + ' before continuing.'); }
    if (data?.learner === learner) return { file, data: { ...empty, ...data } };
  }
  if (fs.existsSync(legacy.slice(0, -5) + '.md') && !fs.existsSync(legacy))
    console.error('Older notes have no learner ID. Review them locally before copying them to ' + current.slice(0, -5) + '.md');
  return { file: current, data: empty };
}

export function saveProgress({ file, data }) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const tmp = file + '.' + process.pid + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, file);
}

// The old one-line-per-session log the skill wrote before the CLI kept JSON; still read so history is not lost.
function legacySessions(repo, learner) {
  const file = path.join(HOME, 'progress', `${path.basename(repo.root)}.md`);
  if (!fs.existsSync(file)) return [];
  return fs.readFileSync(file, 'utf8').split('\n').map((l) => /^(\d{4}-\d\d-\d\d) \| (.+?) \| (.+?) \| confidence (\d)\/5 \| score (\d+)\/(\d+) \| weakest: (.*)$/.exec(l))
    .filter((m) => m && m[2] === learner).map((m) => ({ date: m[1], part: m[3], confidence: +m[4], score: +m[5] / +m[6], raw: `${m[5]}/${m[6]}`, weakest: m[7], legacy: true }));
}

const PROGRESS_USAGE = `usage: learn-code progress [--repo .] [--learner <name>]
       learn-code progress next [--principle <id>]
       learn-code progress diagnose
       learn-code progress assess <principle> --task "<behavior>" --outcome missed|assisted|independent [--date YYYY-MM-DD]
       learn-code progress revisit [--show-notes] [--repo .] [--learner <name>]
       learn-code progress note "<what clicked and what to try next>" [--repo .] [--learner <name>]
       learn-code progress add --part "<part of the code>" --confidence <1-5> --score <right>/<asked> --weakest "<point>" [--at <file:line>]
  Shows (or records) this learner's calibration checks, area ratings and drills for this repository. Kept in
  ${path.join(HOME, 'progress')} (never in the repo), keyed by the repository and git config user.name.`;

export async function progressCommand(argv) {
  const next = argv[0] === 'next';
  const assessment = argv[0] === 'assess';
  const diagnose = argv[0] === 'diagnose';
  const revisit = argv[0] === 'revisit';
  const note = argv[0] === 'note';
  if (note && (!argv[1]?.trim() || argv[1].startsWith('-'))) throw new UsageError('progress note needs a quoted note');
  const add = argv[0] === 'add';
  const args = (note || assessment) ? argv.slice(2) : (add || revisit || diagnose || next) ? argv.slice(1) : argv;
  let o;
  const text = { type: 'string' };
  const options = { repo: text, learner: text, help: { type: 'boolean', short: 'h' } };
  if (assessment) Object.assign(options, { task: text, outcome: text, date: text });
  if (revisit) options['show-notes'] = { type: 'boolean' };
  if (next) options.principle = text;
  if (add) Object.assign(options, { part: text, confidence: text, score: text, weakest: text, at: text });
  try { o = parseArgs({ args, options }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help || (assessment && argv[1] === '--help')) return console.log(PROGRESS_USAGE);
  const repo = openRepo(o.repo || '.');
  const learner = o.learner || repo.learner();
  const p = loadProgress(repo, learner);

  if (next) return console.log(recommend(p.data, o.principle, repo.commit, today()));
  if (assessment) {
    assess(p.data, argv[1], o, today(), repo.commit);
    saveProgress(p);
    return console.log(diagnosis(p.data));
  }
  if (diagnose) {
    const weak = p.data.sessions.filter(s => s.weakest).slice(-3);
    return console.log([diagnosis(p.data), ...weak.map(s => `Earlier check on ${s.part} (${s.raw}) - ${s.weakest}`),
      ...(p.data.drills || []).slice(-3).map(d => `Drill ${d.id} - ${d.fixed ? 'checks passed' : 'no passing edit recorded'}, answer ${d.revealed === false ? 'hidden' : 'shown'}`)].join('\n'));
  }

  const md = p.file.slice(0, -5) + '.md';
  if (revisit) {
    const notes = fs.existsSync(md) ? fs.readFileSync(md, 'utf8').trim().split('\n').filter(Boolean).slice(-5) : [];
    const weak = p.data.sessions.filter(s => s.weakest).slice(-3);
    const drills = (p.data.drills || []).slice(-3).map(d => {
      const outcome = d.fixed ? 'selected checks passed' : d.checked ? 'no passing edit' : 'no passing edit recorded';
      const hints = d.hints == null ? '' : ', ' + plural(d.hints, 'hint');
      const topic = d.exercise || (d.at?.startsWith('fix ') ? 'historical repair' : 'debugging');
      const next = d.followUp && !p.data.drills.some(x => x.exercise === d.followUp) ? ' Try ' + d.followUp + '.' : '';
      return `- ${d.date}: ${d.id} (${topic}) - ${outcome}, answer ${d.revealed === false ? 'hidden' : 'shown'}${hints}.${next}`;
    });
    const due = reviews(p.data, today());
    if (!notes.length && !weak.length && !drills.length && !due.length) return console.log('No saved learning yet. Ask for a lesson, then save what clicked with learn-code progress note.');
    return console.log(['# Revisit what you learned', '', 'Current commit: ' + repo.commit,
      'These are past observations. Recheck the current code before using them.', '',
      ...due, ...drills,
      ...(o['show-notes'] ? [...notes, ...weak.map(s => `- ${s.date}: ${s.part} - revisit ${s.weakest}`)]
        : notes.length || weak.length ? ['Saved notes hidden for recall. Use --show-notes when ready.'] : []), '',
      'Agent: prefer an explicit next request. Otherwise choose a relevant exercise. Ask the learner to explain it from memory before showing the old explanation. Verify against the current code, then try a different boundary or failure. Save a new note only if asked.',
    ].join('\n'));
  }
  if (note) {
    fs.mkdirSync(path.dirname(md), { recursive: true, mode: 0o700 });
    fs.appendFileSync(md, `- ${today()} (${repo.short}) ${argv[1].replace(/\s+/g, ' ').trim()}\n`, { mode: 0o600 });
    return console.log('Saved in ' + md);
  }
  if (add) {
    const confidence = Number(o.confidence);
    const m = /^(\d+)\/(\d+)$/.exec(o.score || '');
    if (!o.part || !(Number.isInteger(confidence) && confidence >= 1 && confidence <= 5) || !m || +m[2] === 0 || +m[1] > +m[2]) throw new UsageError('progress add needs --part, --confidence (a whole number from 1 to 5) and --score <right>/<asked>');
    p.data.sessions.push({ date: today(), part: o.part, confidence, score: +m[1] / +m[2], raw: o.score, weakest: o.weakest || '', at: o.at || '' });
    saveProgress(p);
    console.log(`Recorded for ${learner}: ${o.part}, confidence ${confidence}/5, score ${o.score}.\nSaved in ${p.file}`);
    return;
  }

  const sessions = [...legacySessions(repo, learner), ...p.data.sessions].sort((a, b) => a.date.localeCompare(b.date));
  const out = [`# Progress: ${learner} in ${path.basename(repo.root)}`, ''];
  if (p.data.attempts?.length) out.push(diagnosis(p.data), '');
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
  else if (!sessions.length && !drills.length && !areas && !p.data.attempts?.length) out.push('Nothing recorded yet. After a calibration check: `learn-code progress add --part ... --confidence N --score R/A --weakest "..."`.');
  out.push(`Stored in ${p.file}`);
  console.log(out.join('\n'));
}
