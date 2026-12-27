// `learn-code drill`: break-it practice. The agent writes two or three realistic bugs in the part being learned; this
// tries them in random order in fresh copies and keeps the first one that causes a new test failure,
// so neither the agent nor the learner knows which one it was. The learner then debugs a copy of the code with that
// bug in it, their own way (reading, prints, the debugger, the tests), names the line, fixes it, and sees the answer.
// The copy is a fresh git repository of the commit with the bug committed in, so `git diff` and the history give
// nothing away. Nothing here knows a language: the agent writes the bugs in the file's own language.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { HOME } from '../paths.mjs';
import { Repo, openRepo, parseLocation, repoFolder, repoOption } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { parseOps, applyOps, runOnce, failLines } from './probe.mjs';
import { checkoutFiles } from '../git.mjs';
import { withScratch, linkLocal } from './scratch.mjs';
import { loadProgress, saveProgress, today } from './progress.mjs';
import { code, plural, clipLines, table } from './md.mjs';

const DRILL_USAGE = `usage: learn-code drill plant "<test command>" --bug '<file>:<start>[-<end>]=<code>' --bug ... [--level easy|medium|hard]
                          [--cwd <folder>] [--repo .] [--ref HEAD] [--timeout 300]
       learn-code drill replay "<test command>" --fix <commit> --test-file <path> [--test-file ...] [--repo .]
       learn-code drill guess <id> --at <file>:<line>[-<end>]
       learn-code drill check <id>
       learn-code drill reveal <id> [--hints <0-5>]
       learn-code drill list | clean [<id>]
  plant   tries each --bug (two or three, in the part being learned) in random order and plants the first one that
          makes the command fail only with it, in a copy of the code the learner debugs. Prints the symptom only:
          which candidate was planted is not shown, to you or to them.
  replay  copies the first parent plus selected test changes. The fixed version must pass and the copy must fail.
  guess   whether the learner's line is where the bug is (right lines, right file, or neither); recorded
  check   records the selected test outcome and shows the diff without revealing the solution
  reveal  the planted change, the learner's guesses and fix, recorded in their progress (--hints: how many you gave)
  clean   removes the copies of finished drills (or of one drill)`;

const DIR = path.join(HOME, 'drills');
const drillsDir = (repo) => path.join(DIR, repo.identity());
const metaFile = (repo, id) => path.join(drillsDir(repo), `${id}.json`);

function loadDrill(repo, id) {
  if (!/^d[0-9]+$/.test(id || '')) throw new UsageError('name the drill: learn-code drill list shows them');
  try { return JSON.parse(fs.readFileSync(metaFile(repo, id), 'utf8')); } catch { throw new UsageError(`no drill ${id} for this repository; learn-code drill list shows them`); }
}
const saveDrill = (repo, d) => { fs.mkdirSync(drillsDir(repo), { recursive: true }); fs.writeFileSync(metaFile(repo, d.id), JSON.stringify(d, null, 2) + '\n'); };
function listDrills(repo) {
  try { return fs.readdirSync(drillsDir(repo)).filter((f) => /^d\d+\.json$/.test(f)).map((f) => JSON.parse(fs.readFileSync(path.join(drillsDir(repo), f), 'utf8'))).sort((a, b) => +a.id.slice(1) - +b.id.slice(1)); } catch { return []; }
}

const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// Why a candidate was not planted, or null when it makes a test fail that passes without it.
function verdict(before, result) {
  if (result.timedOut) return 'hung';
  if (result.signal || result.code === 126 || result.code === 127) return 'command interrupted or unavailable';
  if (result.code === 0 && !result.failed.length) return 'broke no test';
  const newly = result.failed.filter((t) => !before.failed.includes(t));
  if (result.reports.some((c) => c.name) ? !newly.length : !result.failLines.length) return 'no failing test identified';
  return null;
}

// A copy of the commit with the bug in it, as a new repository whose only commit already contains the bug.
function makeCopy(repo, d, prepare) {
  const dir = path.join(drillsDir(repo), d.id, path.basename(repo.root));
  fs.mkdirSync(drillsDir(repo), { recursive: true });
  fs.mkdirSync(path.dirname(dir));
  try {
    checkoutFiles(repo.root, repo.commit, dir);
    prepare(dir);
    const g = (...a) => execFileSync('git', ['-C', dir, ...a], { stdio: 'ignore' });
    g('init', '-q');
    g('add', '-f', '-A');
    g('-c', 'user.name=learn-code', '-c', 'user.email=learn-code@localhost', 'commit', '-qm', `${path.basename(repo.root)} at ${repo.commit.slice(0, 10)}, for drill ${d.id}`);
    linkLocal(repo.root, dir, repo.files());
    return dir;
  } catch (e) {
    fs.rmSync(path.dirname(dir), { recursive: true, force: true });
    throw e;
  }
}

// Replay a fix from the first parent, carrying only the explicitly chosen test changes.
// Prove the failure in the very copy the learner gets, with no solution in its git history.
async function replay(repo, cmd, { tests, cwd, level, timeoutSec, exercise }) {
  const parent = repo.gitOk('rev-parse', '--verify', repo.commit + '^1');
  if (!parent) throw new UsageError('The fix needs a locally available parent commit.');
  const base = new Repo(repo.root, parent, 'before the fix');
  if (!tests.length) throw new UsageError('Choose the regression tests with --test-file <file>');
  const paths = tests.map(f => ':(literal)' + f);
  for (const [i, file] of tests.entries()) {
    if (!repo.has(file) || !repo.git('ls-tree', repo.commit, '--', paths[i]).startsWith('100') ||
        !repo.git('diff', '--name-only', parent, repo.commit, '--', paths[i])) {
      throw new UsageError('Expected a new or changed regular test file in the fix: ' + file);
    }
  }
  const before = await withScratch(repo, wt => runOnce(cmd, wt, cwd, timeoutSec, repo.root));
  if (before.code !== 0 || before.failed.length || before.timedOut) throw new UsageError('The fixed version must pass first.\n' + clipLines(before.output, 12));
  const d = { id: nextId(repo), created: today(), root: repo.root, commit: parent, fix: repo.commit, exercise: exercise?.id, followUp: exercise?.followUp, tests, cmd, cwd, timeoutSec, level, status: 'open', guesses: [], checks: [] };
  const patch = execFileSync('git', ['-C', repo.root, 'diff', '--binary', '--no-renames', '--no-ext-diff', parent, repo.commit, '--', ...paths]);
  d.copy = makeCopy(base, d, dir => {
    execFileSync('git', ['apply', '--whitespace=nowarn', '-'], { cwd: dir, input: patch });
  });
  try {
    d.start = copyGit(d, 'rev-parse', 'HEAD');
    const result = await runOnce(cmd, d.copy, cwd, timeoutSec, repo.root);
    result.failLines = failLines(before, result);
    const reason = verdict(before, result);
    if (reason) throw new UsageError('The old code must fail a regression test. ' + reason);
    if (copyGit(d, 'diff', '--name-only', d.start)) throw new UsageError('The test changed tracked files. Choose a clean test command.');
    d.symptom = result.failed.length ? result.failed : result.failLines;
    saveDrill(repo, d);
    return [`# Replay ${d.id}`, '', `Practice copy: ${d.copy}`, `Run ${cmd}${cwd ? ' in ' + cwd : ''}.`,
      'The same command passes after the historical fix. Diagnose this failure in the copy.', '',
      ...d.symptom.slice(0, 6), '', `Check with learn-code drill check ${d.id} from the original repository. Use learn-code drill reveal ${d.id} when ready.`, ''].join('\n');
  } catch (e) {
    fs.rmSync(path.dirname(d.copy), { recursive: true, force: true });
    throw e;
  }
}

const copyGit = (d, ...args) => execFileSync('git', ['-C', d.copy, ...args], { encoding: 'utf8' }).trim();
const nextId = repo => 'd' + (listDrills(repo).reduce((n, x) => Math.max(n, +x.id.slice(1)), 0) + 1);

async function plant(repo, cmd, { bugs, cwd, level, timeoutSec }) {
  if (bugs.length < 2) throw new UsageError('give two or three --bug candidates in the part being learned, so the planted one is not known in advance');
  const cands = shuffle(bugs.map((spec) => { const ops = parseOps(repo, [], [spec]); return { spec, op: ops[0], text: applyOps(ops).get(ops[0].file) }; }));
  const tried = [];
  const before = await withScratch(repo, wt => runOnce(cmd, wt, cwd, timeoutSec, repo.root));
  if (before.timedOut || before.code !== 0 || before.failed.length) {
    throw new UsageError(`the command already fails as committed (${before.timedOut ? 'it hung' : `exit code ${before.code}`}), so a bug can't be told apart from it. Narrow it to tests that pass. End of its output:\n${clipLines(before.output.trimEnd().split('\n').slice(-15).join('\n'), 15)}`);
  }
  const id = nextId(repo);
  const limit = Math.min(timeoutSec, Math.max(30, Math.ceil(before.seconds * 5)));
  let copy, result, c;
  for (const candidate of cands) {
    copy = makeCopy(repo, { id }, dir => fs.writeFileSync(path.join(dir, candidate.op.file), candidate.text));
    try {
      result = await runOnce(cmd, copy, cwd, limit, repo.root);
      result.failLines = failLines(before, result);
      const why = verdict(before, result);
      if (why) tried.push(why);
      else if (copyGit({ copy }, 'diff', '--name-only', 'HEAD')) throw new UsageError('The test changed tracked files. Choose a clean command.');
      else { c = candidate; break; }
    } finally {
      if (!c) fs.rmSync(path.dirname(copy), { recursive: true, force: true });
    }
  }
  const counts = Object.entries(tried.reduce((m, t) => ({ ...m, [t]: (m[t] || 0) + 1 }), {})).map(([k, n]) => `${n} ${k}`).join(', ');
  if (!c) return `# No drill planted\n\nNone of the ${plural(cands.length, 'candidate')} made a test fail only with it (${counts}). Write bugs the tests this command runs would catch: change a condition, a boundary, an order or a default in code those tests reach, keep the code valid, and plant again.\n`;
  const newly = result.failed.filter((t) => !before.failed.includes(t));
  const d = { id, created: today(), root: repo.root, commit: repo.commit, cmd, cwd, timeoutSec, level, status: 'open', candidates: cands.length,
    bug: { file: c.op.file, start: c.op.start, end: c.op.end, code: c.op.code, was: c.op.lines.slice(c.op.start - 1, c.op.end), now: c.op.applied },
    symptom: { failed: newly, failLines: result.failLines, tail: result.output.trimEnd().split('\n').slice(-30).join('\n'), seconds: result.seconds },
    guesses: [], checks: [] };
  d.copy = copy;
  d.start = copyGit(d, 'rev-parse', 'HEAD');
  saveDrill(repo, d);
  const out = [`# Drill ${id} planted`, '',
    `One of your ${plural(cands.length, 'candidate')}, tried in random order, is now in a copy of the code${tried.length ? ` (others tried first: ${counts})` : ''}. Which one is not shown, here or anywhere the learner can see before \`drill reveal\`.`, '',
    `- The learner's copy: \`${d.copy}\`. They debug it there, their own way: read it, add prints, run \`${cmd}\`${cwd ? ` from \`${cwd}\`` : ''}, use a debugger. It is a fresh repository whose one commit already has the bug, so \`git diff\` shows only their own changes.`,
    `- Their real checkout is untouched. Comparing it with the copy would give the answer away; it is a practice, so ask them not to.`, '',
    '## The symptom', '', `\`${cmd}\` failed with the bug (exit code ${result.code}, ${result.seconds}s); as committed it passes.`, ''];
  if (newly.length) out.push('Tests that fail only with the bug:', ...newly.slice(0, 10).map((t) => `- ${t}`), '');
  else if (result.failLines.length) out.push('Lines only the run with the bug printed that mention a failure:', '', code(result.failLines.join('\n')), '');
  out.push('End of the output:', '', code(clipLines(d.symptom.tail, 30)), '',
    `Give the learner the symptom at the drill's level, not this whole report: **easy**, the failing test and its message; **medium**, the failing test's name and what it expected; **hard**, a bug report in a user's words, written from the failing test. The end of the output can name the file and line: don't pass that on above easy.`, '',
    `Next: \`learn-code drill guess ${id} --at <file>:<line>\` when they name a line, \`learn-code drill check ${id}\` when they have changed the copy, \`learn-code drill reveal ${id} --hints <n>\` only on request.`);
  return out.join('\n') + '\n';
}

// The planted lines in the copy: where the bug's lines are, or the lines around a deletion.
const plantedAt = (b) => (b.now.length ? [b.start, b.start + b.now.length - 1] : [Math.max(1, b.start - 1), b.start]);

function guess(repo, d, at) {
  const loc = parseLocation(at);
  const file = loc.file.replace(d.copy + '/', '').replace(/^\.\//, '');
  const [a, b] = plantedAt(d.bug);
  let shift = 0;
  if (file === d.bug.file && d.start) {
    const diff = copyGit(d, 'diff', '--no-color', '--no-ext-diff', '--no-textconv', '-U0', d.start, '--', ':(literal)' + file);
    for (const hunk of diff.matchAll(/^@@ -(\d+)(?:,(\d+))? \+\d+(?:,(\d+))? @@/gm)) {
      const start = Number(hunk[1]), removed = Number(hunk[2] ?? 1);
      if (start + removed <= a && start < a) shift += Number(hunk[3] ?? 1) - removed;
      else if (removed && start <= b) return 'The original lines have changed. Use drill check to test your edit.\n';
    }
  }
  const hit = file === d.bug.file && loc.start <= b + shift && loc.end >= a + shift;
  const result = hit ? 'hit' : file === d.bug.file ? 'right file' : 'elsewhere';
  d.guesses.push({ at: `${file}:${loc.start}${loc.end > loc.start ? '-' + loc.end : ''}`, result, date: today() });
  saveDrill(repo, d);
  const say = { hit: `**Yes: ${file}:${loc.start}${loc.end > loc.start ? '-' + loc.end : ''} is where the bug is.** Ask them what is wrong there and why it causes the symptom, then to fix it in the copy and run \`learn-code drill check ${d.id}\`.`,
    'right file': `**Not those lines, but the right file.** Tell them only "not there" unless the hint ladder has reached naming the file.`,
    elsewhere: '**Not there, and not in that file.** Tell them "not there"; ask what the symptom rules out before the next guess.' }[result];
  return `# Drill ${d.id}: guess ${d.guesses.length}\n\n${say}\n`;
}

async function check(repo, d) {
  if (!fs.existsSync(d.copy)) throw new UsageError(`the copy for ${d.id} is gone (${d.copy})`);
  if (d.fix && copyGit(d, 'diff', '--name-only', d.start, '--', ...d.tests.map(f => ':(literal)' + f))) {
    throw new UsageError('Restore the original test files before checking the repair.');
  }
  const r = await runOnce(d.cmd, d.copy, d.cwd, d.timeoutSec || 300, repo.root);
  const diff = copyGit(d, 'diff', d.start || 'HEAD', '--', '.');
  const fixed = r.code === 0 && !r.failed.length && !r.timedOut;
  d.checks.push({ date: today(), fixed, changed: !!diff });
  if (d.status !== 'revealed') {
    d.status = fixed && diff ? 'passed' : 'open';
    recordAttempt(repo, d);
  }
  saveDrill(repo, d);
  const out = [`# Drill ${d.id}: check`, '', fixed ? (diff ? `**Selected checks passed: \`${d.cmd}\` passes in the copy with their change.**` : `**The command passes, but nothing in the copy changed.** It should fail there; run it again or check the copy is the one they edited.`) :
    `**Not fixed yet: \`${d.cmd}\` still ${r.timedOut ? 'hangs' : `fails (exit code ${r.code})`}.**`, ''];
  out.push(diff ? 'Their changes in the copy:' : 'They have not changed the copy.', '');
  if (diff) out.push(code(clipLines(diff, 60), 'diff'), '');
  if (!fixed) out.push('End of the output:', '', code(clipLines(r.output.trimEnd().split('\n').slice(-20).join('\n'), 20)), '');
  if (fixed && diff) {
    out.push('What behavior does this check cover? Find another caller or input that could still fail.');
    if (d.followUp && d.status !== 'revealed') out.push(`Try the related exercise before revealing the full patch: \`learn-code practice start ${d.followUp}${repoOption(repo)}\`.`);
  }
  return out.join('\n') + '\n';
}

// One row per exercise. Preserve what happened before the learner saw the answer.
function recordAttempt(repo, d) {
  const p = loadProgress(repo);
  const last = d.checks.at(-1);
  const shown = d.status === 'revealed';
  const row = {
    id: d.id, date: today(), level: d.level, commit: d.commit, exercise: d.exercise, followUp: d.followUp,
    revealed: shown, checked: !!last, fixed: Boolean(last?.fixed && last.changed),
    found: d.fix ? null : d.guesses.some(g => g.result === 'hit'), guesses: d.guesses.length,
    hints: d.hints ?? null, at: shown ? (d.fix ? 'fix ' + d.fix.slice(0, 10) : bugLocation(d)) : 'hidden',
  };
  p.data.drills = [...(p.data.drills || []).filter(x => x.id !== d.id), row];
  saveProgress(p);
}

function bugLocation(d) {
  return d.bug.file + ':' + d.bug.start + (d.bug.end > d.bug.start ? '-' + d.bug.end : '');
}

function reveal(repo, d, hints) {
  const last = d.checks.at(-1);
  const fixed = Boolean(last?.fixed && last.changed);
  const loc = d.fix ? 'fix ' + d.fix.slice(0, 10) : bugLocation(d);
  const answer = d.fix ? [`# Replay ${d.id}: the original repair (${d.fix})`, '',
    code(clipLines(repo.git('diff', d.commit, d.fix, '--', ...d.tests.map(f => ':(exclude,literal)' + f)), 100), 'diff'),
    'Compare behavior and tradeoffs. A different implementation can be correct.', ''] :
    [`# Drill ${d.id}: the planted bug`, '', `At ${loc} (committed line numbers), ${d.bug.now.length ? 'this' : 'these lines were deleted'}:`, '',
    code([...d.bug.was.map((l) => '- ' + l), ...d.bug.now.map((l) => '+ ' + l)].join('\n'), 'diff'), ''];
  const out = [...answer, `- Guesses: ${d.guesses.length ? d.guesses.map((g) => `${g.at} (${g.result})`).join(', ') : 'none'}`,
    `- Selected checks passed with an edit: ${fixed ? 'yes' : 'no'}${hints === null ? '' : `; hints given: ${hints}`}`, '',
    'Close it: what kind of bug is it (a wrong condition, a boundary, an order, a default, a missing guard...), which test or review would have caught it sooner, and where else in this code the same kind could hide.'];
  if (d.status !== 'revealed') {
    d.status = 'revealed';
    d.hints = hints;
    saveDrill(repo, d);
    recordAttempt(repo, d);
    out.push('', `Recorded in your progress. \`learn-code drill clean ${d.id}\` removes the copy.`);
  }
  return out.join('\n') + '\n';
}

export async function drillCommand(argv, exercise) {
  const sub = argv[0];
  if (!sub || sub === '--help' || sub === '-h') return console.log(DRILL_USAGE);
  if (!['plant', 'replay', 'guess', 'check', 'reveal', 'list', 'clean'].includes(sub)) throw new UsageError(`unknown drill command ${sub}`);
  let o;
  try {
    o = parseArgs({ args: argv.slice(1), strict: true, allowPositionals: true, options: {
      fix: { type: 'string' }, 'test-file': { type: 'string', multiple: true },
      repo: { type: 'string' }, ref: { type: 'string' }, bug: { type: 'string', multiple: true }, level: { type: 'string' }, cwd: { type: 'string' },
      timeout: { type: 'string' }, at: { type: 'string' }, hints: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  const v = o.values;
  if (v.help) return console.log(DRILL_USAGE);
  if (sub === 'replay' && (!v.fix || v.ref)) throw new UsageError('drill replay needs --fix <commit> instead of --ref');
  const repo = openRepo(v.repo || '.', v.fix || v.ref || 'HEAD');

  if (sub === 'plant' || sub === 'replay') {
    if (o.positionals.length !== 1) throw new UsageError('drill ' + sub + ' takes one quoted test command');
    const level = v.level || 'medium';
    if (!['easy', 'medium', 'hard'].includes(level)) throw new UsageError('--level is easy, medium or hard');
    const timeoutSec = v.timeout ? Number(v.timeout) : 300;
    if (!(timeoutSec > 0)) throw new UsageError('--timeout must be a number of seconds');
    const cwd = repoFolder(repo, v.cwd);
    if (sub === 'replay') return process.stdout.write(await replay(repo, o.positionals[0], { tests: v['test-file'] || [], cwd, level, timeoutSec, exercise }));
    return process.stdout.write(await plant(repo, o.positionals[0], { bugs: v.bug || [], cwd, level, timeoutSec }));
  }
  if (sub === 'list') {
    const ds = listDrills(repo);
    if (!ds.length) return console.log('No drills for this repository yet: learn-code drill plant "<test command>" --bug ... --bug ...');
    return console.log(table(['drill', 'created', 'level', 'status', 'guesses', 'copy'], ds.map((d) => [d.id, d.created, d.level, d.status, d.guesses.length, fs.existsSync(d.copy) ? d.copy : '(removed)'])));
  }
  if (sub === 'clean') {
    const ds = o.positionals[0] ? [loadDrill(repo, o.positionals[0])] : listDrills(repo).filter((d) => d.status === 'revealed');
    for (const d of ds) fs.rmSync(path.dirname(d.copy), { recursive: true, force: true });
    return console.log(ds.length ? `Removed the copies of ${ds.map((d) => d.id).join(', ')}.` : 'No finished drills to clean.');
  }
  const d = loadDrill(repo, o.positionals[0]);
  if (sub === 'guess') {
    if (d.fix) throw new UsageError('Historical fixes can span multiple files. Use drill check to test your repair.');
    if (!v.at) throw new UsageError('drill guess needs --at <file>:<line>[-<end>]');
    return process.stdout.write(guess(repo, d, v.at));
  }
  if (sub === 'check') return process.stdout.write(await check(repo, d));
  const hints = v.hints === undefined ? null : Number(v.hints);
  if (hints !== null && !(hints >= 0 && hints <= 5)) throw new UsageError('--hints is a number from 0 to 5');
  process.stdout.write(reveal(repo, d, hints));
}

// For `learn-code progress`: the drills this learner finished.
export function drillRows(drills = []) {
  return drills.map((x) => [x.id, x.date, x.exercise || x.at, x.level, x.revealed === false ? 'hidden' : 'shown', x.found == null ? '-' : x.found ? 'yes' : 'no', x.fixed ? 'yes' : 'no', x.hints ?? '?', x.guesses]);
}
export const DRILL_HEADERS = ['drill', 'date', 'exercise', 'level', 'answer', 'found', 'checks passed', 'hints', 'guesses'];
