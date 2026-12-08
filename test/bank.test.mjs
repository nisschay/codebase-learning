import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { schedule, calibration, calibrationPoints, addDays } from '../src/evidence/progress.mjs';

const LIMITS = 'def clamp(n):\n    if n > 10:\n        return 10\n    return n\n';
const TEST = 'import unittest\nfrom limits import clamp\n\n\nclass ClampTest(unittest.TestCase):\n    def test_caps_at_ten(self):\n        self.assertEqual(clamp(50), 10)\n';

function setup(t) {
  const r = fixtureRepo([{ files: { 'limits.py': LIMITS, 'test_limits.py': TEST }, author: 'Ada', message: 'clamp' }]);
  const home = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-home-')));
  t.after(() => { r.cleanup(); fs.rmSync(home, { recursive: true, force: true }); });
  const run = (args, input) => cli(args, { cwd: r.dir, home, input });
  return { r, home, run };
}

const ADD = ['bank', 'add', '--question', 'What does clamp(50) return, and which line decides it?', '--answer', '10: the `if n > 10` guard on line 2.',
  '--check', 'python3 -m unittest test_limits', '--at', 'limits.py:2-3', '--kind', 'predict', '--topic', 'limits'];

test('bank add pins a question to lines, verifies its check, and refuses a check that fails', (t) => {
  const { r, run } = setup(t);
  const added = run(ADD);
  assert.equal(added.code, 0, added.err);
  assert.match(added.out, /^added what-does-clamp-50-return-and-[0-9a-f]{6} \(check passed in /);
  const files = fs.readdirSync(path.join(r.dir, '.learn-code', 'bank'));
  assert.equal(files.length, 1);
  const q = JSON.parse(fs.readFileSync(path.join(r.dir, '.learn-code', 'bank', files[0]), 'utf8'));
  assert.deepEqual(q.anchors.map((a) => [a.file, a.start, a.end]), [['limits.py', 2, 3]]);
  assert.equal(q.commit, r.shas[0]);
  assert.equal(q.verified.commit, r.shas[0]);
  assert.equal(q.status, 'active');

  const failing = run(['bank', 'add', '--question', 'q', '--answer', 'a', '--check', 'python3 -c "raise SystemExit(3)"', '--at', 'limits.py:1']);
  assert.equal(failing.code, 2);
  assert.match(failing.err, /the check failed \(exit code 3\)/);
  assert.match(run(['bank', 'add', '--question', 'q', '--answer', 'a', '--check', 'true', '--at', 'limits.py:9']).err, /limits\.py has 4 lines/);
  fs.writeFileSync(path.join(r.dir, 'limits.py'), LIMITS + '# local edit\n');
  assert.match(run(['bank', 'add', '--question', 'q', '--answer', 'a', '--check', 'true', '--at', 'limits.py:1']).err, /uncommitted changes/);
  assert.equal(worktrees(r.dir), 1, 'every scratch worktree is removed');

  const list = run(['bank', 'list']).out;
  assert.match(list, /# Question bank \(1 question\)/);
  assert.match(list, /\| predict \| What does clamp\(50\) return/);
  const show = run(['bank', 'show', q.id.slice(0, 12)]).out;
  assert.match(show, /\*\*Answer\*\*: 10: the `if n > 10` guard/);
  assert.match(show, /limits\.py:2-3 \(unchanged\)/);
});

test('bank due hides answers, record spaces the next review, and progress shows calibration', (t) => {
  const { r, run, home } = setup(t);
  run(ADD);
  const id = fs.readdirSync(path.join(r.dir, '.learn-code', 'bank'))[0].replace(/\.json$/, '');
  const due = run(['bank', 'due', '--learner', 'Grace']);
  assert.equal(due.code, 0, due.err);
  assert.match(due.out, /# Due for Grace: 1 question/);
  assert.match(due.out, new RegExp(`\\*\\*${id}\\*\\* \\(predict; new\\)`));
  assert.doesNotMatch(due.out, /guard on line 2/, 'due never prints the answer');

  const wrong = run(['bank', 'record', id, '--score', '0', '--confidence', '5', '--learner', 'Grace']);
  assert.equal(wrong.code, 0, wrong.err);
  assert.match(wrong.out, /Box 1, next due \d{4}-\d\d-\d\d \(in 1 day\); confidently wrong/);
  assert.match(wrong.out, /confidence 100% against a score of 0%.*overconfident/);
  assert.match(run(['bank', 'due', '--learner', 'Grace']).out, /Nothing due today; the next review is on/);
  assert.match(run(['bank', 'due', '--learner', 'Ada']).out, /Due for Ada: 1 question/, 'progress is per learner');
  assert.equal(run(['bank', 'record', id, '--score', '2', '--confidence', '3']).code, 2);

  const files = fs.readdirSync(path.join(home, '.learn-code', 'progress'), { recursive: true }).filter((f) => f.endsWith('.json'));
  assert.deepEqual(files.map((f) => path.basename(f)).sort(), ['grace.json']);
  r.commit({ files: {}, message: 'share the bank' });
  const clone = path.join(path.dirname(r.dir), 'another name');
  execFileSync('git', ['clone', '-q', r.dir, clone]);
  assert.match(cli(['bank', 'due', '--learner', 'Grace'], { cwd: clone, home }).out, /Nothing due today/, 'a clone in another folder shares the progress');

  const added = run(['progress', 'add', '--learner', 'Grace', '--part', 'clamp', '--confidence', '2', '--score', '3/3', '--weakest', 'none', '--at', 'limits.py:2']);
  assert.equal(added.code, 0, added.err);
  const shown = run(['progress', '--learner', 'Grace']).out;
  assert.match(shown, /# Progress: Grace in my repo/);
  assert.match(shown, /\| \d{4}-\d\d-\d\d \| clamp \| 2\/5 \| 3\/3 \| none \(limits\.py:2\) \|/);
  assert.match(shown, /1 question answered; 0 due now/);
  assert.match(shown, /Over the last 2 answers: confidence 63% against a score of 50%/);
});

test('bank check re-pins moved lines, flags changed ones, retires deleted files, and exits 1 for CI', (t) => {
  const { r, run } = setup(t);
  run(ADD);
  const bankFile = path.join(r.dir, '.learn-code', 'bank', fs.readdirSync(path.join(r.dir, '.learn-code', 'bank'))[0]);
  const ok = run(['bank', 'check', '--run']);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.match(ok.out, /Every question still matches its code/);

  r.commit({ files: { 'limits.py': '"""Limits."""\n\n' + LIMITS }, message: 'docstring' });
  const moved = run(['bank', 'check', '--write']);
  assert.equal(moved.code, 0, moved.out);
  assert.match(moved.out, /\| moved \| limits\.py:2-3 moved to 4-5 \|/);
  assert.deepEqual(JSON.parse(fs.readFileSync(bankFile, 'utf8')).anchors.map((a) => [a.start, a.end]), [[4, 5]]);

  r.commit({ files: { 'limits.py': '"""Limits."""\n\n' + LIMITS.replace('n > 10', 'n >= 10') }, message: 'cap at ten inclusive' });
  const stale = run(['bank', 'check']);
  assert.equal(stale.code, 1);
  assert.match(stale.out, /\| active \| stale \| limits\.py:4-5 changed \|/);
  assert.match(stale.out, /1 question must not be taught as they are/);
  assert.equal(JSON.parse(fs.readFileSync(bankFile, 'utf8')).status, 'active', 'without --write nothing is written');
  run(['bank', 'check', '--write']);
  const q = JSON.parse(fs.readFileSync(bankFile, 'utf8'));
  assert.equal(q.status, 'stale');
  assert.equal(q.flag.since, r.shas.at(-1));
  assert.match(run(['bank', 'due']).out, /The bank has no active questions yet|Nothing due/);
  assert.match(run(['bank', 'list']).out, /No active questions/);

  r.commit({ files: { 'limits.py': null, 'test_limits.py': null }, message: 'drop limits' });
  run(['bank', 'check', '--write']);
  assert.equal(JSON.parse(fs.readFileSync(bankFile, 'utf8')).status, 'retired');
  assert.equal(run(['bank', 'check']).code, 0, 'retired questions are no longer checked');
  assert.equal(run(['bank', 'check', '--ref=-x']).code, 2);
  assert.equal(worktrees(r.dir), 1);
});

test('the spacing rule and calibration', () => {
  let s = schedule(undefined, { score: 1, confidence: 3, date: '2026-01-01' });
  assert.deepEqual([s.box, s.due], [1, '2026-01-02']);
  s = schedule(s, { score: 1, confidence: 4, date: '2026-01-02' });
  assert.deepEqual([s.box, s.due], [2, '2026-01-05']);
  s = schedule(s, { score: 0.6, confidence: 4, date: '2026-01-05' });
  assert.deepEqual([s.box, s.due, s.confidentlyWrong], [2, '2026-01-08', false]);
  s = schedule(s, { score: 0.2, confidence: 5, date: '2026-01-08' });
  assert.deepEqual([s.box, s.due, s.confidentlyWrong], [1, '2026-01-09', true]);
  for (let i = 0; i < 6; i++) s = schedule(s, { score: 1, confidence: 5, date: addDays('2026-02-01', i * 40) });
  assert.equal(s.box, 5, 'box 5 is the top');
  assert.equal(s.due, addDays('2026-02-01', 200 + 35));

  const pts = (pairs) => calibrationPoints({ questions: {}, sessions: pairs.map(([c, sc], i) => ({ date: addDays('2026-01-01', i), confidence: c, score: sc })) });
  assert.equal(calibration([]), null);
  const over = calibration(pts([[5, 0.2], [5, 0.4], [4, 0.3]]));
  assert.equal(over.label, 'overconfident');
  const shrinking = calibration(pts([[5, 0], [5, 0], [5, 0], [3, 0.5], [3, 0.5], [3, 0.5]]));
  assert.ok(shrinking.trend < 0, 'the gap shrinks as confidence meets the score');
  assert.equal(calibration(pts([[1, 1]])).label, 'underconfident');
});
