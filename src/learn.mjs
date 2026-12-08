// `learn-code learn`: watch a narrated explainer video of real code, practise with an interactive tutor, or both;
// or read the real code with every line translated beside it (src/read.mjs).
// Watch: snapshot the commit -> Claude reads it and writes a storyboard shaped by your choices -> checks, with
// Claude fixing what fails -> Kokoro voices it -> the player renders frames -> ffmpeg muxes.
// Practise: a Claude Code session in a scratch copy of the code, running the codebase-tutor skill.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CACHE, RUNS, HOME, ROOT, expandHome } from './paths.mjs';
import { validate, prepare, balanceQuiz, loadRuns } from './storyboard.mjs';
import { withScratch } from './evidence/scratch.mjs';
import { openRepo } from './evidence/repo.mjs';
import { knownRespellings } from './text.mjs';
import { unknownWords } from './voice.mjs';
import { layoutCheck } from './render.mjs';
import { runClaude } from './claude.mjs';
import { resolveCommit } from './git.mjs';
import { UsageError } from './errors.mjs';
import { PRACTICE, startTutor } from './tutor.mjs';
import { readLesson } from './read.mjs';
import { finish } from './finish.mjs';
import { myRecentPrs, stackOf, prSource, changesSource, historySource, incidentSource } from './sources.mjs';
import { STYLES, DEPTHS, AUDIENCES, FOCUS, PACES, DEFAULT_BRIEF, schemaFor, limitsFor, researchPrompt } from './learning.mjs';

export const usage = `usage: learn-code [learn] --repo <git repo> [--ref HEAD] [options]
  With no options in a terminal, it asks what you want, step by step. Every answer can be given as a flag instead.
  --mode watch|practice|both|read   --question "<what to learn>"   (read: a page of the real code, translated line by line)
  Instead of part of the codebase, a video about:
    --pr <number>                     a pull request and the stack it is in (--single for just that one)
    --changes 7d|<from>..<to>         what changed over a stretch of time (try --audience consumer for client teams)
    --history <path>                  how a file or folder got to be the way it is
    --incident <notes file or folder> what went wrong and what on-call should take from it (--fix <PR number or commit>)
  --style ${Object.keys(STYLES).join('|')}
  --practice ${Object.keys(PRACTICE).join('|')}
  --depth ${Object.keys(DEPTHS).join('|')}   --audience ${Object.keys(AUDIENCES).join('|')}
  --focus "Data and storage,Failure handling"   --known "<what you know>"   --skip "<what to leave out>"
  --quiz | --no-quiz   --pace ${Object.keys(PACES).join('|')}   --slug <name>   --fresh   --revise "<note>"   --no-video
  --menu (only list suggested questions)   --dry-run (print the brief and stop)   --yes (ask nothing)
  --model claude-opus-5-5   --budget 10 (max USD per Claude call)
Runs and caches live in ${HOME} (set LEARN_CODE_HOME to move them).`;

export { UsageError };

const OPTIONS = Object.fromEntries([
  ...['repo', 'ref', 'model', 'budget', 'mode', 'question', 'pr', 'changes', 'history', 'incident', 'fix', 'style', 'practice',
    'depth', 'audience', 'focus', 'known', 'skip', 'pace', 'slug', 'revise'].map((k) => [k, { type: 'string' }]),
  ...['single', 'menu', 'quiz', 'no-quiz', 'fresh', 'no-video', 'yes', 'dry-run', 'help'].map((k) => [k, { type: 'boolean' }]),
]);


const MENU_SCHEMA = JSON.stringify({ type: 'object', additionalProperties: false, required: ['summary', 'areas'], properties: {
  summary: { type: 'string', maxLength: 300 },
  areas: { type: 'array', minItems: 3, maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['name', 'questions'], properties: {
    name: { type: 'string', maxLength: 40 },
    questions: { type: 'array', minItems: 2, maxItems: 5, items: { type: 'object', additionalProperties: false, required: ['q', 'level'], properties: {
      q: { type: 'string', maxLength: 100 }, level: { type: 'string', enum: ['starter', 'intermediate', 'advanced'] } } } } } } } } });

const MENU_PROMPT = 'You are helping someone new decide what to learn about this codebase. Skim its structure, entry points, main services and data model (do not read everything). ' +
  'Then propose 12 to 16 questions worth learning, grouped into 3 to 5 areas of the codebase. Each question must be answerable by reading this code, specific to it (name the real feature or flow), and phrased the way a curious teammate would ask it. ' +
  'Mix starter, intermediate and advanced questions. `summary` says in one or two plain sentences what this codebase is.';

const GETTING_STARTED = [
  { value: 'How do I set this project up, run it and its tests, and make my first change the way this team expects?', name: 'Set it up, run the tests, make a first change' },
  { value: "What are this codebase's rules and conventions (layers, naming, config, tests), and where are they written down or checked?", name: 'The rules and conventions, and where they are checked' },
];

export const log = (s) => console.log(`\x1b[2m[${new Date().toTimeString().slice(0, 8)}]\x1b[0m ${s}`);
const tilde = (p) => (p.startsWith(process.env.HOME + '/') ? '~' + p.slice(process.env.HOME.length) : p);

export async function learn(argv) {
  let o;
  try { o = parseArgs({ args: argv, options: OPTIONS, strict: true, allowPositionals: false }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help) { console.log(usage); return; }
  if (!o.repo) throw new UsageError('--repo is required');
  const repo = expandHome(o.repo);
  if (!fs.existsSync(path.join(repo, '.git')) && !isGitRepo(repo)) throw new UsageError(`${o.repo} is not a git repository`);
  const ref = o.ref || 'HEAD';
  const model = o.model || 'claude-opus-5-5';
  const interactive = process.stdin.isTTY && process.stdout.isTTY && !o.yes;

  // ---------- 1. the commit and a read-only snapshot of it ----------
  const git = (...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  let commit;
  try { commit = resolveCommit(repo, ref); } catch (e) { throw new UsageError(e.message); }
  if (!commit) throw new UsageError(`can't resolve ${ref} in ${repo}`);
  const repoName = (() => { try { return git('remote', 'get-url', 'origin').replace(/\.git$/, '').split(/[:/]/).slice(-2).join('/'); } catch { return path.basename(repo); } })();
  log(`${repoName} ${ref} @ ${commit.slice(0, 8)}`);

  // ---------- 1b. or something else to learn: a PR stack, recent changes, a file's history, an incident ----------
  let pick = o.pr ? 'pr' : o.changes ? 'changes' : o.history ? 'history' : o.incident ? 'incident' : null;
  if (interactive && !pick && !o.question && !o.mode && !o.menu) await askWhat(o, { repo, ref, commit, git }).then((p) => (pick = p));
  let source = null;
  if (pick === 'pr') {
    const n = String(o.pr).replace('#', '');
    const chain = stackOf(repo, n).filter((p) => !o.single || p.number === +n);
    log('pull requests: ' + chain.map((p) => `#${p.number} ${p.title}`).join('\n  then '));
    source = prSource(repo, chain, CACHE);
  }
  if (pick === 'changes') source = changesSource(repo, ref, o.changes, CACHE);
  if (pick === 'history') source = historySource(repo, ref, o.history, CACHE);
  if (pick === 'incident') source = incidentSource(repo, ref, expandHome(o.incident), o.fix, CACHE);
  const src = source ? source.dir : snapshot(repo, commit);
  if (source) log(`${source.style}: ${source.label} (${tilde(source.dir)})`);
  const claude = (prompt, opts) => runClaude(prompt, { model, budget: o.budget, cwd: src, log, ...opts });

  // ---------- 2. suggested questions, found by reading the repo (cached per commit) ----------
  const menuFile = path.join(CACHE, `menu-${commit.slice(0, 12)}.json`);
  const wantsMenu = !source && ((interactive && !o.question) || o.menu);
  const menuPromise = !wantsMenu ? null : fs.existsSync(menuFile) ? Promise.resolve(JSON.parse(fs.readFileSync(menuFile, 'utf8'))) : (async () => {
    const res = await claude(MENU_PROMPT, { schema: MENU_SCHEMA, model: 'claude-sonnet-5-5', log: () => {} });
    fs.writeFileSync(menuFile, JSON.stringify(res.structured_output, null, 2));
    return res.structured_output;
  })();
  // Built in the background while the learner answers; never left as an unhandled rejection.
  menuPromise?.catch(() => {});
  if (o.menu) {
    const menu = await menuPromise;
    console.log('\n' + menu.summary + '\n');
    for (const a of menu.areas) console.log(a.name + '\n' + a.questions.map((q) => `  - ${q.q}  (${q.level})`).join('\n') + '\n');
    return;
  }

  // ---------- 3. what the learner wants ----------
  const brief = { ...DEFAULT_BRIEF, focus: [] };
  let mode = o.mode, question = o.question, practiceMode = o.practice;
  if (source) {
    if (mode && mode !== 'watch') throw new UsageError(`--mode ${mode} works on part of the codebase; a ${pick} is explained as a video`);
    mode = 'watch';
    question ??= source.question;
    if (source.quiz) brief.quiz = true;
  }
  for (const k of ['style', 'depth', 'audience', 'known', 'skip', 'pace']) if (o[k]) brief[k] = o[k];
  if (o.focus) brief.focus = o.focus.split(',').map((s) => s.trim()).filter(Boolean);
  if (o.quiz) brief.quiz = true;
  if (o['no-quiz']) brief.quiz = false;

  if (interactive) {
    const { select, checkbox, input, confirm, Separator } = await import('@inquirer/prompts');
    const choices = (obj) => Object.entries(obj).map(([value, v]) => ({ value, name: v.label, description: v.hint || v.guide }));
    if (!source) console.log('\nScanning the code for good questions to learn while you answer a few of mine.\n');
    mode ??= await select({ message: 'How do you want to learn?', choices: [
      { value: 'watch', name: 'Watch a video', description: 'A narrated explainer built from the real code, in the style and depth you choose.' },
      { value: 'practice', name: 'Practise with a tutor', description: 'An interactive Claude session that questions, drills and sets exercises on the real code.' },
      { value: 'both', name: 'Both: watch, then practise', description: 'The tutor knows what the video showed and builds on it.' },
      { value: 'read', name: 'Read the code, translated', description: 'A page of the real code with every line explained beside it, checks along the way and who to ask.' }] });
    if (!o.audience) brief.audience = await select({ message: 'Who is learning?', choices: choices(AUDIENCES) });
    if ((mode === 'watch' || mode === 'both') && !o.style && !source) brief.style = await select({ message: 'Which way of learning suits you?', choices: choices(STYLES), pageSize: 8 });
    if ((mode === 'practice' || mode === 'both') && !practiceMode) practiceMode = await select({ message: 'How should the tutor work with you?', choices: choices(PRACTICE) });
    if (!o.depth) brief.depth = await select({ message: 'How deep?', default: 'standard', choices: choices(DEPTHS) });
    if (!o.focus) brief.focus = await checkbox({ message: 'Anything to focus on? (space to pick, enter to skip)', choices: FOCUS.map((f) => ({ value: f, name: f })) });
    if (!o.known) brief.known = await input({ message: 'What do you already know about it? (optional)' });
    if (!o.skip) brief.skip = await input({ message: 'Anything to leave out? (optional)' });
    if (mode === 'watch' || mode === 'both') {
      if (brief.style !== 'recall' && !o.quiz && !o['no-quiz']) brief.quiz = await confirm({ message: 'End the video with a short quiz?', default: brief.quiz });
      if (!o.pace) brief.pace = await select({ message: 'Narration pace?', default: 'normal', choices: Object.entries(PACES).map(([value, v]) => ({ value, name: v.label })) });
    }
    if (!question) {
      process.stdout.write('Finding questions in the code...');
      const menu = await menuPromise.catch((e) => { console.log(' (could not build the menu: ' + e.message.slice(0, 120) + ')'); return null; });
      process.stdout.write('\r\x1b[K');
      if (menu) console.log('\x1b[2m' + menu.summary + '\x1b[0m\n');
      const picked = await select({ message: 'What do you want to learn?', pageSize: 20, choices: [
        ...(menu ? menu.areas.flatMap((a) => [new Separator(`── ${a.name}`), ...a.questions.map((q) => ({ value: q.q, name: `${q.q}  \x1b[2m${q.level}\x1b[0m` }))]) : []),
        new Separator('── Getting started'), ...GETTING_STARTED,
        new Separator('──'), { value: '', name: 'Ask my own question' }] });
      question = picked || await input({ message: 'Your question:', validate: (s) => s.trim().length > 8 || 'A full question, please' });
    }
  }
  mode ??= 'watch';
  practiceMode ??= 'socratic';
  if (!question) throw new UsageError('--question is required when not running interactively');
  if (!['watch', 'practice', 'both', 'read'].includes(mode)) throw new UsageError(`unknown --mode ${mode}`);
  for (const [k, set] of [['style', STYLES], ['depth', DEPTHS], ['audience', AUDIENCES], ['pace', PACES]]) if (!set[brief[k]]) throw new UsageError(`unknown --${k} ${brief[k]}`);
  if (!PRACTICE[practiceMode]) throw new UsageError(`unknown --practice ${practiceMode}`);
  const unknownFocus = brief.focus.filter((f) => !FOCUS.includes(f));
  if (unknownFocus.length) throw new UsageError(`unknown --focus ${unknownFocus.join(', ')} (choose from: ${FOCUS.join(', ')})`);

  if (o['dry-run']) { console.log(JSON.stringify({ mode, practice: practiceMode, question, ...brief }, null, 2)); return; }
  const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);
  // Named after the repository too, so the same question about two repositories never shares a run.
  const slug = o.slug || [slugify(path.basename(repo)), ...(source ? [source.slug, brief.depth] : [slugify(question), mode === 'read' ? 'read' : brief.style, brief.depth])].join('-');
  const run = path.join(RUNS, slug);
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'brief.json'), JSON.stringify({ question, mode, practice: practiceMode, ...brief }, null, 2) + '\n');
  log(`${mode === 'practice' ? PRACTICE[practiceMode].label : mode === 'read' ? 'Reading page' : source ? source.style : STYLES[brief.style].label}, ${DEPTHS[brief.depth].label.toLowerCase()}: "${question}"`);

  // ---------- 4. read ----------
  if (mode === 'read') {
    await readLesson({ run, repoPath: repo, repoName, ref, commit, question, brief, claude, fresh: o.fresh, open: interactive, log });
    return;
  }

  // ---------- 5. watch ----------
  let sb = null;
  if (mode !== 'practice') {
    const schema = schemaFor(brief), limits = limitsFor(brief);
    const sbFile = path.join(run, 'storyboard.json');
    const save = () => fs.writeFileSync(sbFile, JSON.stringify(sb, null, 2) + '\n');
    // `repoPath` lets `learn-code render --run` re-render without being told where the code is.
    const meta = { repo: repoName, repoPath: repo, ref, question, brief,
      ...(source ? { commit: source.top, kind: source.kind, label: source.label, trees: source.trees, parents: source.parents, tags: source.tags, prs: source.prs } : { commit }) };
    // A saved storyboard is reused only when it is about the same code, asked the same way. Pace only changes the voice.
    const saved = fs.existsSync(sbFile) && !o.fresh ? JSON.parse(fs.readFileSync(sbFile, 'utf8')) : null;
    const same = (a, b) => JSON.stringify({ ...a, pace: 0 }) === JSON.stringify({ ...b, pace: 0 });
    const stale = saved && (saved.repoPath !== repo ? 'another repository' : saved.commit !== meta.commit ? 'another commit' : saved.question !== question ? 'another question' : !same(saved.brief, brief) ? 'other choices' : null);
    // The run styles show real runs: Claude writes in a scratch checkout with the dependencies linked, may run
    // learn-code trace and why there, and every run is logged so the checks can hold each scene to it.
    const traces = path.join(run, 'traces');
    if (o.fresh) fs.rmSync(traces, { recursive: true, force: true });
    const runs = STYLES[brief.style].runs && !source;
    const write = async (work) => {
      if (saved && !stale) {
        sb = { ...saved, brief };
        log('reusing ' + tilde(sbFile) + ' (--fresh to start over)');
      } else {
        if (stale) log(`the saved storyboard in ${tilde(run)} is for ${stale}; writing a new one`);
        log(`claude (${model}) is reading the code...`);
        const res = await claude(researchPrompt(brief, { question, repo: repoName, ref, commit, source }), { schema, ...work });
        sb = { ...meta, session: res.session_id, ...res.structured_output };
        save();
      }
      const ask = async (prompt) => {
        const res = await claude(prompt, { schema, resume: sb.session, ...work });
        sb = { ...meta, session: res.session_id, ...res.structured_output, pronounceChecked: sb.pronounceChecked };
        save();
      };
      if (o.revise) {
        log('sending the review note to claude...');
        await ask('A reviewer watched the video and asks for this change. Make it, keep everything else, and answer with the whole storyboard.\n\n' + o.revise);
      }
      // Checks; whatever fails goes back to the same Claude session, up to three rounds.
      for (let round = 0; ; round++) {
        const runs = loadRuns(traces);
        const problems = validate(sb, repo, limits, runs);
        if (!problems.length) problems.push(...await layoutCheck(prepare(sb, repo, {}, runs)));
        if (!problems.length) { log('storyboard passes all checks'); break; }
        log(`${problems.length} problem(s):\n  - ` + problems.join('\n  - '));
        if (round === 3) throw new Error('storyboard still fails its checks; see ' + sbFile);
        log('asking claude to fix them...');
        await ask('The storyboard fails these checks. Fix every one (re-read the code where a range is involved) and answer with the whole corrected storyboard. Change nothing else.\n\n- ' + problems.join('\n- '));
      }
      // Names the voice's dictionary doesn't know: one chance for Claude to say how they sound.
      // Respellings Claude already gave are expected to be unknown to the dictionary; only new words count.
      const said = knownRespellings(sb.pronounce);
      const norm = (w) => w.toLowerCase().replace(/'s$/, '');
      const unknown = unknownWords(sb).filter((w) => !said.has(norm(w)) && !w.split('-').every((p) => said.has(norm(p))));
      if (unknown.length && !sb.pronounceChecked) {
        log('words the voice will guess: ' + unknown.join(', ') + '; asking claude how they sound...');
        const res = await claude('The voice has no dictionary entry for these words and will guess how to say them: ' + unknown.join(', ') + '. For each one a guess could get wrong (names, products, jargon, abbreviations), add a `pronounce` entry spelling how it sounds in plain English. Ordinary words need nothing. Change nothing else and answer with the whole storyboard.', { schema, resume: sb.session, ...work });
        // Only the pronunciations are taken, so a slip elsewhere can't undo the checked storyboard.
        sb = { ...sb, session: res.session_id, pronounce: res.structured_output.pronounce || sb.pronounce, pronounceChecked: true };
        log('pronounce: ' + (sb.pronounce || []).map((p) => `${p.word} → ${p.say}`).join(', '));
      }
    };
    if (runs) {
      // This copy of learn-code, as a command, whether or not it is installed.
      const bin = path.join(run, 'bin');
      fs.mkdirSync(bin, { recursive: true });
      fs.writeFileSync(path.join(bin, 'learn-code'), `#!/bin/sh\nexec "${process.execPath}" "${path.join(ROOT, 'bin', 'learn-code.mjs')}" "$@"\n`, { mode: 0o755 });
      await withScratch(openRepo(repo, commit), (wt) => write({
        cwd: wt, run: ['learn-code trace:*', 'learn-code why:*'],
        env: { LEARN_CODE_TRACE_LOG: traces, PATH: `${bin}${path.delimiter}${process.env.PATH}`, BASH_DEFAULT_TIMEOUT_MS: '600000', BASH_MAX_TIMEOUT_MS: '900000' },
      }));
    } else await write({});
    balanceQuiz(sb);
    save();
    await finish(run, sb, repo, { video: !o['no-video'], open: interactive, log });
  }

  // ---------- 6. practise ----------
  if (mode !== 'watch') {
    if (source) throw new UsageError('practice works on part of the codebase, not on a ' + pick);
    if (mode === 'both' && interactive) {
      const { confirm } = await import('@inquirer/prompts');
      if (!(await confirm({ message: 'Ready to practise what the video covered?', default: true }))) return;
    }
    startTutor({ repo, repoName, ref, commit, slug, run, question, practiceMode, brief, storyboard: sb, model, log });
  }
}

function isGitRepo(dir) {
  try { execFileSync('git', ['-C', dir, 'rev-parse', '--git-dir'], { stdio: 'ignore' }); return true; } catch { return false; }
}

// A read-only copy of the commit for Claude to read: no .git, no uncommitted files, nothing from other branches.
function snapshot(repo, commit) {
  const dir = path.join(CACHE, 'src-' + commit.slice(0, 12));
  if (fs.existsSync(dir)) return dir;
  // Per process, so two runs on the same new commit don't extract into one folder; the first to finish wins.
  const tmp = `${dir}.part-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  execFileSync('tar', ['-x', '-C', tmp], { input: execFileSync('git', ['-C', repo, 'archive', commit], { maxBuffer: 1 << 30 }) });
  try { fs.renameSync(tmp, dir); } catch (e) { if (!fs.existsSync(dir)) throw e; fs.rmSync(tmp, { recursive: true, force: true }); }
  return dir;
}

// The first question in a terminal: which kind of thing to learn. Fills in the matching option on `o`.
async function askWhat(o, { repo, ref, commit, git }) {
  const { select, input, Separator } = await import('@inquirer/prompts');
  const pick = await select({ message: 'What do you want to learn?', choices: [
    { value: 'code', name: 'Part of the codebase', description: 'A flow, feature or part of the code at ' + ref + '.' },
    { value: 'pr', name: 'A pull request or stack', description: 'What a change does and why, PR by PR, with the changed lines highlighted.' },
    { value: 'changes', name: 'What changed recently', description: 'Everything that landed over a stretch of time, grouped by what it means for you.' },
    { value: 'history', name: 'How a part got this way', description: 'The story of one file or folder: its versions, and why it changed.' },
    { value: 'incident', name: 'An incident', description: 'From your notes and the code: what broke, why, the fix, and what on-call should watch for.' }] });
  if (pick === 'pr') {
    process.stdout.write('Looking up your recent pull requests...');
    const stacks = myRecentPrs(repo);
    process.stdout.write('\r\x1b[K');
    const row = (p) => `#${p.number} ${p.title.slice(0, 70)}  \x1b[2m${p.state.toLowerCase()}, +${p.additions} -${p.deletions}\x1b[0m`;
    o.pr = await select({ message: 'Which one? (a stack is explained as a whole)', pageSize: 20, choices: [
      ...stacks.filter((s) => s.length > 1).flatMap((s) => [new Separator(`── stack of ${s.length}`), { value: s.at(-1).number, name: s.map((p) => '#' + p.number).join(' -> ') + '  \x1b[2mwhole stack\x1b[0m' }, ...s.map((p) => ({ value: p.number, name: '   ' + row(p) }))]),
      new Separator('── single'), ...stacks.filter((s) => s.length === 1).map(([p]) => ({ value: p.number, name: row(p) })),
      new Separator('──'), { value: 'other', name: 'Another pull request (type its number)' }] });
    if (o.pr === 'other') o.pr = await input({ message: 'Pull request number:', validate: (v) => /^#?\d+$/.test(v.trim()) || 'A number, please' });
    o.pr = String(o.pr).trim();
  }
  if (pick === 'changes') {
    const span = await select({ message: 'Over what stretch?', choices: [
      { value: '7d', name: 'The last 7 days' }, { value: '14d', name: 'The last 14 days' }, { value: '30d', name: 'The last 30 days' },
      { value: '', name: 'Between two tags, branches or commits' }] });
    o.changes = span || await input({ message: 'From..to (for example v1.4..v1.5):', validate: (v) => /\S\.\.\S/.test(v) || 'Two refs joined by ..' });
  }
  if (pick === 'history') o.history = await input({ message: 'Which file or folder? (path from the repo root)', validate: (v) => {
    try { git('cat-file', '-e', `${commit}:${v.replace(/^\/+|\/+$/g, '')}`); return true; } catch { return `Not found at ${ref}`; } } });
  if (pick === 'incident') {
    o.incident = await input({ message: 'Your notes (a postmortem, plan, timeline or logs; a file or a folder):', validate: (v) => fs.existsSync(expandHome(v)) || 'No such file or folder' });
    o.fix = await input({ message: 'The fix, if there is one (a pull request number or a commit; optional):' }) || undefined;
  }
  return pick === 'code' ? null : pick;
}
