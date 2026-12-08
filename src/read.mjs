// `learn-code learn --mode read`: a reading page. Claude picks the stretches of real code that answer the question and
// translates every line into plain words; the checks hold each range to the commit; the page shows the code from git,
// the notes level with their lines, inline checks, a glossary, and who knows each stretch best.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.mjs';
import { DEPTHS, AUDIENCES } from './learning.mjs';
import { openRepo } from './evidence/repo.mjs';
import { activeKnowers, lineLink } from './evidence/who.mjs';
import { buildPage, openBrowser } from './pages.mjs';

const SECTIONS = { glance: [3, 4], standard: [5, 8], deep: [9, 14] };
const MAX_LINES = 40, NOTE_LINES = 12;

const str = (maxLength) => ({ type: 'string', maxLength });
const obj = (properties) => ({ type: 'object', additionalProperties: false, required: Object.keys(properties).filter((k) => k !== 'check'), properties });

export function lessonSchema(depth) {
  const [min, max] = SECTIONS[depth];
  return JSON.stringify(obj({
    title: str(80),
    why: str(500),
    sections: { type: 'array', minItems: min, maxItems: max, items: obj({
      id: str(40), title: str(60), why: str(320), file: str(300), start: { type: 'integer', minimum: 1 }, end: { type: 'integer', minimum: 1 },
      notes: { type: 'array', minItems: 1, items: obj({ start: { type: 'integer', minimum: 1 }, end: { type: 'integer', minimum: 1 }, text: str(520) }) },
      check: obj({ q: str(220), options: { type: 'array', minItems: 3, maxItems: 4, items: obj({ text: str(160), right: { type: 'boolean' }, why: str(320) }) } }),
    }) },
    glossary: { type: 'array', maxItems: 12, items: obj({ term: str(40), plain: str(220) }) },
    summary: { type: 'array', minItems: 2, maxItems: 4, items: str(240) },
    next: { type: 'array', minItems: 3, maxItems: 3, items: str(140) },
  }));
}

export function readPrompt(brief, { question, repo, ref, commit }) {
  const lines = [`- ${AUDIENCES[brief.audience].guide}`, `- Depth: **${DEPTHS[brief.depth].label}**.`];
  if (brief.focus.length) lines.push(`- Spend most of the lesson on: ${brief.focus.join(', ')}.`);
  if (brief.known) lines.push(`- They already know: ${brief.known}. Don't explain that again; build on it.`);
  if (brief.skip) lines.push(`- Leave out: ${brief.skip}.`);
  const [min, max] = SECTIONS[brief.depth];
  return fs.readFileSync(path.join(ROOT, 'prompts', 'read.md'), 'utf8')
    .replaceAll('{{question}}', question).replaceAll('{{repo}}', repo).replaceAll('{{ref}}', ref).replaceAll('{{commit}}', commit.slice(0, 8))
    .replace('{{brief}}', lines.join('\n')).replaceAll('{{sections}}', `${min} to ${max}`)
    .replaceAll('{{maxLines}}', String(MAX_LINES)).replaceAll('{{noteLines}}', String(NOTE_LINES));
}

// What is wrong with a lesson, as sentences Claude can act on. Ranges are checked against the commit's real files.
export function checkLesson(lesson, repo) {
  const err = [];
  const ids = new Set();
  const words = [lesson.why, ...lesson.summary, ...lesson.sections.flatMap((s) => [s.title, s.why, ...s.notes.map((n) => n.text), ...(s.check ? [s.check.q, ...s.check.options.flatMap((o) => [o.text, o.why])] : [])])].join('\n').toLowerCase();
  for (const [i, s] of lesson.sections.entries()) {
    const at = `section ${i + 1} (${s.id})`;
    if (!/^[a-z0-9][a-z0-9-]{0,39}$/.test(s.id)) err.push(`${at}: id must be lowercase words joined by dashes`);
    if (ids.has(s.id)) err.push(`${at}: id is used twice`);
    ids.add(s.id);
    const text = repo.has(s.file) ? repo.read(s.file) : null;
    if (text === null) { err.push(`${at}: ${s.file} is not a text file in the commit`); continue; }
    const lines = text.split('\n');
    if (s.start > s.end || s.end > lines.length) { err.push(`${at}: lines ${s.start}-${s.end} are not in ${s.file}, which has ${lines.length} lines`); continue; }
    if (s.end - s.start + 1 > MAX_LINES) err.push(`${at}: ${s.end - s.start + 1} lines; keep a section to ${MAX_LINES} or split it`);
    let prev = s.start - 1;
    for (const n of s.notes) {
      if (n.start > n.end || n.start < s.start || n.end > s.end) { err.push(`${at}: the note on lines ${n.start}-${n.end} is outside the section's lines ${s.start}-${s.end}`); continue; }
      if (n.start <= prev) err.push(`${at}: the note on lines ${n.start}-${n.end} overlaps the one before it or is out of order`);
      if (n.end - n.start + 1 > NOTE_LINES) err.push(`${at}: the note on lines ${n.start}-${n.end} covers ${n.end - n.start + 1} lines; split it (at most ${NOTE_LINES})`);
      prev = Math.max(prev, n.end);
    }
    const bare = [];
    for (let l = s.start; l <= s.end; l++) if (lines[l - 1].trim() && !s.notes.some((n) => l >= n.start && l <= n.end)) bare.push(l);
    if (bare.length) err.push(`${at}: ${bare.length === 1 ? 'line' : 'lines'} ${ranges(bare)} of ${s.file} ${bare.length === 1 ? 'has' : 'have'} no note; every line that is not blank needs one`);
    if (s.check) {
      const right = s.check.options.filter((o) => o.right).length;
      if (right !== 1) err.push(`${at}: the check has ${right} right options; it needs exactly one`);
    }
  }
  const checks = lesson.sections.filter((s) => s.check).length;
  if (checks < Math.floor(lesson.sections.length / 3)) err.push(`only ${checks} section(s) end with a check; about every second section should`);
  for (const g of lesson.glossary) if (!words.includes(g.term.toLowerCase())) err.push(`glossary: "${g.term}" is not used anywhere in the lesson; use it or drop it`);
  return err;
}

const ranges = (ns) => ns.reduce((out, n) => { const last = out.at(-1); if (last && n === last[1] + 1) last[1] = n; else out.push([n, n]); return out; }, [])
  .map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(', ');

// Models put the right option first or in the middle; it goes where the section's ID says, the same every time.
function placeRight(options, id) {
  const right = options.find((o) => o.right), rest = options.filter((o) => o !== right);
  const at = [...id].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % options.length;
  return [...rest.slice(0, at), right, ...rest.slice(at)];
}

// The page's data: the lesson with each section's real lines, a link to them and the people who know them best.
export function lessonData(lesson, repo, meta) {
  return { ...meta, ...lesson, sections: lesson.sections.map((s) => {
    const lines = repo.read(s.file).split('\n').slice(s.start - 1, s.end);
    const people = activeKnowers(repo, { label: `${s.file}:${s.start}-${s.end}`, file: s.file, start: s.start, end: s.end }, { useGh: false }).slice(0, 2).map((p) => p.name);
    return { ...s, ...(s.check ? { check: { ...s.check, options: placeRight(s.check.options, s.id) } } : {}), lines, people, link: lineLink(repo, `${s.file}:${s.start}-${s.end}`) };
  }) };
}

// Writes (or reuses) the lesson, fixes what fails the checks with the same Claude session, then writes the page.
export async function readLesson({ run, repoPath, repoName, ref, commit, question, brief, claude, fresh, open, log }) {
  const repo = openRepo(repoPath, commit);
  const file = path.join(run, 'lesson.json');
  const key = { repoPath, commit, question, brief: { ...brief, pace: 0, quiz: 0, style: 0 } };
  const saved = fs.existsSync(file) && !fresh ? JSON.parse(fs.readFileSync(file, 'utf8')) : null;
  let doc;
  const schema = lessonSchema(brief.depth);
  if (saved && JSON.stringify(saved.key) === JSON.stringify(key)) {
    doc = saved;
    log(`reusing ${file} (--fresh to start over)`);
  } else {
    log('claude is reading the code and writing the lesson...');
    const res = await claude(readPrompt(brief, { question, repo: repoName, ref, commit }), { schema });
    doc = { key, session: res.session_id, lesson: res.structured_output };
  }
  const save = () => fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n');
  save();
  for (let round = 0; ; round++) {
    const problems = checkLesson(doc.lesson, repo);
    if (!problems.length) { log('the lesson passes all checks'); break; }
    log(`${problems.length} problem(s):\n  - ` + problems.join('\n  - '));
    if (round === 3) throw new Error('the lesson still fails its checks; see ' + file);
    log('asking claude to fix them...');
    const res = await claude('The lesson fails these checks. Fix every one (re-read the code where a range is involved) and answer with the whole corrected lesson. Change nothing else.\n\n- ' + problems.join('\n- '), { schema, resume: doc.session });
    doc = { ...doc, session: res.session_id, lesson: res.structured_output };
    save();
  }
  const page = path.join(run, 'page.html');
  fs.writeFileSync(page, buildPage('read', lessonData(doc.lesson, repo, { repo: repoName, commit: commit.slice(0, 10), question, learner: repo.learner() })));
  log(`reading page: ${page}`);
  if (open) openBrowser(page);
  return page;
}
