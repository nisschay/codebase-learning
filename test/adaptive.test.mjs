import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, fixtureRepo, worktrees } from './evidence-helpers.mjs';

function project(t) {
  const repo = fixtureRepo([{ files: { 'run.sh': 'echo old\n' } }]);
  t.after(() => { try { assert.equal(worktrees(repo.dir), 1); } finally { repo.cleanup(); } });
  const call = (...args) => cli(args, { cwd: repo.dir, home: path.dirname(repo.dir) });
  const ok = (...args) => {
    const r = call(...args);
    assert.equal(r.code, 0, r.err);
    return r.out;
  };
  const progress = (...args) => ok('progress', ...args);
  const record = (id, task, outcome, ...args) => progress('assess', id, '--task', task, '--outcome', outcome, ...args);
  return { ...repo, call, ok, progress, record };
}

test('diagnosis separates observations from self-confidence and keeps learner histories private', t => {
  const r = project(t);
  r.progress('add', '--part', 'cache', '--confidence', '5', '--score', '0/1', '--weakest', 'stale entry');
  assert.match(r.progress('diagnose'), /stale entry/);
  assert.match(r.progress('diagnose'), /No assessed attempts/);
  r.record('caching', 'stale response', 'missed');
  r.record('caching', 'out of order writes', 'assisted');
  const report = r.progress('diagnose');
  assert.match(report, /caching.*2 attempts.*1 missed.*1 assisted.*0 independent/);
  assert.match(report, /out of order writes/);
  assert.doesNotMatch(r.progress('diagnose', '--learner', 'Other'), /stale|out of order/);
  assert.match(r.progress(), /caching/);
  for (const args of [['unknown', 'x', 'missed'], ['caching', '  ', 'missed'], ['caching', 'x', 'passed']]) {
    assert.equal(r.call('progress', 'assess', args[0], '--task', args[1], '--outcome', args[2]).code, 2);
  }
  assert.equal(r.git('status', '--porcelain'), '');
});

test('the curriculum offers ten concrete investigations and a new task for each', t => {
  const r = project(t);
  const list = r.ok('curriculum');
  for (const id of ['state', 'abstraction', 'separation', 'dependencies', 'concurrency', 'retries', 'errors', 'caching', 'performance', 'testing']) {
    assert.ok(list.includes(id));
    const lesson = r.ok('curriculum', id);
    assert.match(lesson, /Predict[\s\S]*Check[\s\S]*Tradeoff[\s\S]*Try next/);
  }
  assert.match(r.ok('curriculum', 'concurrency'), /finish.*first/i);
  assert.equal(r.call('curriculum', 'invalid').code, 2);
});

test('guidance adapts per topic, never treating a repeated answer as transfer', t => {
  const r = project(t);
  const next = id => r.progress('next', '--principle', id);
  assert.match(next('errors'), /predict.*reason/i);
  r.record('errors', 'timeout', 'missed');
  assert.match(next('errors'), /worked example/i);
  r.record('errors', 'cancel', 'assisted');
  assert.match(next('errors'), /hint.*request/i);
  r.record('errors', 'cleanup', 'independent');
  assert.match(next('errors'), /different caller/i);
  assert.match(next('errors'), /Cancel the operation/);
  r.record('errors', ' CLEANUP ', 'independent');
  assert.doesNotMatch(next('errors'), /contribution/i);
  r.record('errors', 'shutdown', 'independent');
  assert.match(next('errors'), /contribution/i);
  assert.doesNotMatch(next('errors'), /Cancel the operation/);
  assert.match(next('concurrency'), /predict.*reason/i);
  r.record('errors', 'recovery', 'missed');
  assert.match(next('errors'), /worked example/i);
  r.commit({ files: { 'run.sh': 'echo new' } });
  assert.match(next('errors'), /revision changed/i);
  assert.equal(r.call('progress', 'next', '--principle', 'made-up').code, 2);
});

test('a contribution reproduces a specific failure then passes that check and a separate regression', t => {
  const r = project(t);
  const verify = ['contribute', 'sh check.sh', '--test-file', 'check.sh', '--include', 'check.sh',
    '--failure', 'FAIL old output', '--regression', 'sh guard.sh'];
  r.commit({ files: { 'guard.sh': 'test -s run.sh && ! grep -q broken run.sh\n' } });
  const write = (file, text) => fs.writeFileSync(path.join(r.dir, file), text + '\n');
  write('check.sh', 'test "$(sh run.sh)" = new || { echo "FAIL old output"; exit 2; }');
  write('run.sh', 'echo new');
  const before = r.git('status', '--porcelain');
  const result = r.ok(...verify);
  assert.match(result, /Reproduced.*FAIL old output/);
  assert.match(result, /Selected checks passed/);
  assert.equal(r.git('status', '--porcelain'), before);
  assert.equal(r.call(...verify.map(x => x === 'FAIL old output' ? 'different error' : x)).code, 1);
  assert.equal(r.call(...verify.map(x => x === 'sh guard.sh' ? 'sh check.sh' : x)).code, 2);
  const hiddenFailure = `echo '<testsuite><testcase name="regression"><failure/></testcase></testsuite>' > report.xml`;
  const hidden = r.call(...verify.map(x => x === 'sh guard.sh' ? hiddenFailure : x));
  assert.equal(hidden.code, 1);
  assert.match(hidden.out, /Regression on HEAD failed/);
  write('run.sh', 'echo new # broken');
  const regression = r.call(...verify);
  assert.equal(regression.code, 1);
  assert.match(regression.out, /regression.*failed/i);
  write('run.sh', 'echo wrong');
  assert.equal(r.call(...verify).code, 1);
  write('check.sh', 'echo "FAIL old output"; exit 127');
  assert.equal(r.call(...verify).code, 1);
  write('check.sh', 'exit 0');
  assert.equal(r.call(...verify).code, 1);
  assert.equal(r.git('status', '--porcelain'), before);
});

test('review dates follow real calendar days, favor overdue practice and resist repeated answers', t => {
  const r = project(t);
  const record = (id, task, outcome, date) => r.record(id, task, outcome, '--date', date);
  record('state', 'close screen', 'independent', '2024-02-22');
  assert.match(r.progress('revisit'), /state.*due 2024-02-29/);
  record('state', 'close screen', 'independent', '2024-02-29');
  assert.match(r.progress('revisit'), /state.*due 2024-03-07/);
  record('state', 'two windows', 'independent', '2024-03-07');
  assert.match(r.progress('revisit'), /state.*due 2024-03-21/);
  record('state', 'reopen app', 'assisted', '2024-03-22');
  record('errors', 'offline', 'missed', '2024-03-21');
  record('testing', 'empty list', 'independent', '2024-03-24');
  const revisit = r.progress('revisit');
  assert.match(revisit, /errors.*due 2024-03-22[\s\S]*state.*due 2024-03-25/);
  assert.doesNotMatch(revisit, /two windows|empty list/);
  assert.match(r.progress('next'), /Errors and recovery/);
  assert.match(r.progress('next', '--principle', 'state'), /State ownership/);
  for (const date of ['2024-02-30', '2024-03-20', '2999-01-01', 'yesterday']) {
    assert.equal(r.call('progress', 'assess', 'errors', '--date', date, '--task', 'x', '--outcome', 'missed').code, 2);
  }
  r.record('errors', 'recovery', 'independent');
  assert.match(r.progress('revisit'), /errors.*scheduled/);
});

test('early success preserves a short review and due recall precedes contribution', t => {
  const r = project(t);
  r.record('state', 'restart', 'missed', '--date', '2024-02-20');
  r.record('state', 'refresh', 'independent', '--date', '2024-02-20');
  assert.match(r.progress('revisit'), /state.*due 2024-02-21/);
  r.record('state', 'reset', 'independent', '--date', '2024-02-21');
  assert.match(r.progress('next'), /memory/);
  assert.doesNotMatch(r.progress('next'), /contribution/);
  r.record('state', 'cache', 'independent');
  assert.match(r.progress('next'), /nothing is due/i);
});
