// `learn-code-media learn`: a narrated explainer video of real code, or a page of the real code with every line translated
// beside it (`--mode read`, src/read.mjs).
// A video: snapshot the commit -> Claude reads it and writes a storyboard shaped by your choices -> checks, with
// Claude fixing what fails -> Kokoro voices it -> the player renders frames -> ffmpeg muxes.
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { CACHE, runFolder, slugify, HOME, expandHome } from './paths.mjs';
import { validate, prepare, balanceQuiz, loadRuns } from './storyboard.mjs';
import { withScratch } from 'learn-code/scratch';
import { openRepo } from 'learn-code/repo';
import { knownRespellings } from './text.mjs';
import { unknownWords } from './voice.mjs';
import { layoutCheck } from './render.mjs';
import { runClaude } from './claude.mjs';
import { checkoutFiles, resolveCommit } from 'learn-code/git';
import { UsageError } from 'learn-code/errors';
import { readLesson } from './read.mjs';
import { finish } from './finish.mjs';
import { myRecentPrs, stackOf, prSource, changesSource } from './sources.mjs';
import { STYLES, DEPTHS, AUDIENCES, DEFAULT_BRIEF, schemaFor, limitsFor, researchPrompt } from './learning.mjs';

export const usage = `usage: learn-code-media [learn] --repo <git repo> [--ref HEAD] [options]
  With no options in a terminal, it asks what you want. Every answer can be given as a flag instead.
  --question "<what to learn>"   --mode watch|read   (read: a page of the real code, translated line by line)
  Instead of part of the codebase, a video about:
    --pr <number>                 a pull request and the stack it is in (--single for just that one)
    --changes 7d|<from>..<to>     what changed over a stretch of time (try --audience consumer for client teams)
  --style ${Object.keys(STYLES).join('|')}   (part of the codebase only)
  --depth ${Object.keys(DEPTHS).join('|')}   --audience ${Object.keys(AUDIENCES).join('|')}
  --note "<what to spend the time on, what you already know, what to leave out>"
  --quiz | --no-quiz   --slug <name>   --fresh   --revise "<note>"   --no-video
  --dry-run (print the brief and stop)   --yes (ask nothing)
  --model claude-opus-5-5   --budget 10 (max USD per Claude call)
Runs and caches live in ${HOME} (set LEARN_CODE_HOME to move them).`;

const OPTIONS = Object.fromEntries([
  ...['repo', 'ref', 'model', 'budget', 'mode', 'question', 'pr', 'changes', 'style', 'depth', 'audience', 'note', 'slug', 'revise'].map((k) => [k, { type: 'string' }]),
  ...['single', 'quiz', 'no-quiz', 'fresh', 'no-video', 'yes', 'dry-run', 'help'].map((k) => [k, { type: 'boolean' }]),
]);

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

  // ---------- 2. what to learn: part of the code, a PR stack, or recent changes ----------
  let pick = o.pr ? 'pr' : o.changes ? 'changes' : null;
  if (o.pr && o.changes) throw new UsageError('choose one of --pr and --changes');
  if (interactive && !pick && !o.question && !o.mode) pick = await askWhat(o, repo);
  if (pick && o.mode && o.mode !== 'watch') throw new UsageError(`--mode ${o.mode} works on part of the codebase; a ${pick === 'pr' ? 'pull request' : 'set of changes'} is explained as a video`);
  if (pick && o.style) throw new UsageError(`--style is for part of the codebase; a ${pick === 'pr' ? 'pull request' : 'set of changes'} video has its own order`);

  const brief = { ...DEFAULT_BRIEF };
  for (const k of ['style', 'depth', 'audience', 'note']) if (o[k]) brief[k] = o[k];
  if (o.quiz) brief.quiz = true;
  if (o['no-quiz']) brief.quiz = false;
  let mode = pick ? 'watch' : o.mode, question = o.question;
  if (interactive) {
    const { select, input } = await import('@inquirer/prompts');
    const choices = (obj) => Object.entries(obj).map(([value, v]) => ({ value, name: v.label, description: v.hint || v.guide }));
    mode ??= await select({ message: 'How do you want to learn?', choices: [
      { value: 'watch', name: 'Watch a video', description: 'A narrated explainer built from the real code, in the style and depth you choose.' },
      { value: 'read', name: 'Read the code, translated', description: 'A page of the real code with every line explained beside it, checks along the way and who to ask.' }] });
    if (mode === 'watch' && !pick && !o.style) brief.style = await select({ message: 'Which way of learning suits you?', choices: choices(STYLES) });
    if (!o.depth) brief.depth = await select({ message: 'How deep?', default: 'standard', choices: choices(DEPTHS) });
    if (!question && !pick) question = await input({ message: 'What do you want to learn?', validate: (q) => q.trim().length > 8 || 'A full question, please' });
  }
  mode ??= 'watch';
  if (!['watch', 'read'].includes(mode)) throw new UsageError(`unknown --mode ${mode} (watch or read)`);
  for (const [k, set] of [['style', STYLES], ['depth', DEPTHS], ['audience', AUDIENCES]]) if (!set[brief[k]]) throw new UsageError(`unknown --${k} ${brief[k]} (one of ${Object.keys(set).join(', ')})`);
  if (mode === 'read') {
    const ignored = ['revise', 'quiz', 'no-quiz', 'style', 'no-video'].find(k => o[k] !== undefined);
    if (ignored) throw new UsageError('--' + ignored + ' is only for videos.');
  }
  if (!question && !pick) throw new UsageError('--question is required when not running interactively');
  if (o['dry-run']) { console.log(JSON.stringify({ mode, ...(pick ? { [pick]: o[pick] } : { question }), ...brief }, null, 2)); return; }

  let source = null;
  if (pick === 'pr') {
    const n = String(o.pr).replace('#', '');
    const chain = stackOf(repo, n).filter((p) => !o.single || p.number === +n);
    log('pull requests: ' + chain.map((p) => `#${p.number} ${p.title}`).join('\n  then '));
    source = prSource(repo, chain, CACHE, o.fresh);
  }
  if (pick === 'changes') source = changesSource(repo, ref, o.changes, CACHE, o.fresh);
  if (source) log(`${source.style}: ${source.label} (${tilde(source.dir)})`);
  question ??= source.question;
  const src = source ? source.dir : snapshot(repo, commit);
  const claude = (prompt, opts) => runClaude(prompt, { model, budget: o.budget, cwd: src, log, ...opts });

  // ---------- 3. the run folder ----------
  // Named after the repository too, so the same question about two repositories never shares a run.
  const slug = o.slug || [slugify(path.basename(repo)), ...(source ? [source.slug, brief.depth] : [slugify(question), mode === 'read' ? 'read' : brief.style, brief.depth])].join('-');
  const run = runFolder(slug);
  fs.mkdirSync(run, { recursive: true });
  fs.writeFileSync(path.join(run, 'brief.json'), JSON.stringify({ question, mode, ...brief }, null, 2) + '\n');
  log(`${mode === 'read' ? 'Reading page' : source ? source.style : STYLES[brief.style].label}, ${DEPTHS[brief.depth].label.toLowerCase()}: "${question}"`);

  // ---------- 4. read ----------
  if (mode === 'read') {
    await readLesson({ run, repoPath: repo, repoName, ref, commit, question, brief, claude, fresh: o.fresh, open: interactive, log });
    return;
  }

  // ---------- 5. watch ----------
  let sb = null;
  const schema = schemaFor(brief), limits = limitsFor(brief);
  const sbFile = path.join(run, 'storyboard.json');
  const save = () => fs.writeFileSync(sbFile, JSON.stringify(sb, null, 2) + '\n');
  // `repoPath` lets `learn-code-media render --run` re-render without being told where the code is.
  const meta = { repo: repoName, repoPath: repo, ref, question, brief,
    ...(source ? { sourceKey: source.key, commit: source.top, kind: source.kind, label: source.label, trees: source.trees, parents: source.parents, tags: source.tags, prs: source.prs } : { commit }) };
  // A saved storyboard is reused only when it is about the same code, asked the same way.
  const saved = fs.existsSync(sbFile) && !o.fresh ? JSON.parse(fs.readFileSync(sbFile, 'utf8')) : null;
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const stale = saved && (saved.repoPath !== repo ? 'another repository' : saved.commit !== meta.commit ? 'another commit' : saved.sourceKey !== meta.sourceKey ? 'updated source evidence' : saved.question !== question ? 'another question' : !same(saved.brief, brief) ? 'other choices' : null);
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
    fs.writeFileSync(path.join(bin, 'learn-code'), `#!/bin/sh\nexec "${process.execPath}" "${fileURLToPath(import.meta.resolve('learn-code/cli'))}" "$@"\n`, { mode: 0o755 });
    await withScratch(openRepo(repo, commit), (wt) => write({
      cwd: wt, run: ['learn-code trace:*', 'learn-code why:*'],
      env: { LEARN_CODE_TRACE_LOG: traces, PATH: `${bin}${path.delimiter}${process.env.PATH}`, BASH_DEFAULT_TIMEOUT_MS: '600000', BASH_MAX_TIMEOUT_MS: '900000' },
    }));
  } else await write({});
  balanceQuiz(sb);
  save();
  await finish(run, sb, repo, { video: !o['no-video'], open: interactive, log });
}

function isGitRepo(dir) {
  try { execFileSync('git', ['-C', dir, 'rev-parse', '--git-dir'], { stdio: 'ignore' }); return true; } catch { return false; }
}

// A read-only copy of the commit for Claude to read: no .git, no uncommitted files, nothing from other branches.
function snapshot(repo, commit) {
  const dir = path.join(CACHE, 'checkout-' + commit);
  if (fs.existsSync(dir)) return dir;
  // Per process, so two runs on the same new commit don't extract into one folder; the first to finish wins.
  const tmp = `${dir}.part-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  fs.mkdirSync(tmp, { recursive: true });
  try {
    checkoutFiles(repo, commit, tmp);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw e;
  }
  try { fs.renameSync(tmp, dir); } catch (e) { if (!fs.existsSync(dir)) throw e; fs.rmSync(tmp, { recursive: true, force: true }); }
  return dir;
}

// The first question in a terminal: which kind of thing to learn. Fills in the matching option on `o`.
async function askWhat(o, repo) {
  const { select, input, Separator } = await import('@inquirer/prompts');
  const pick = await select({ message: 'What do you want to learn?', choices: [
    { value: 'code', name: 'Part of the codebase', description: 'A flow, feature or part of the code.' },
    { value: 'pr', name: 'A pull request or stack', description: 'What a change does and why, PR by PR, with the changed lines highlighted.' },
    { value: 'changes', name: 'What changed recently', description: 'Everything that landed over a stretch of time, grouped by what it means for you.' }] });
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
  return pick === 'code' ? null : pick;
}
