import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, fixtureRepo, worktrees } from './evidence-helpers.mjs';

function project(t, files) {
  const r = fixtureRepo([{ files }]);
  const home = path.dirname(r.dir);
  const call = (...args) => cli(args, { cwd: r.dir, home });
  function ok(...args) {
    const res = call(...args);
    assert.equal(res.code, 0, res.err);
    return res.out;
  }
  t.after(() => assert.equal(worktrees(r.dir), 1));
  t.after(r.cleanup);
  return { ...r, home, call, ok };
}

test('review the staged or working version without altering the index or the checkout', t => {
  const r = project(t, { 'app.sh': 'limit=3\necho "$limit"\n', 'gone': 'old' });
  const write = (file, data) => fs.writeFileSync(path.join(r.dir, file), data);
  write('app.sh', 'limit=5\necho "$limit"\n');
  write('staged', 'one');
  r.git('add', '-A');
  write('app.sh', 'limit=7\necho "$limit"\n');
  write('staged', 'two');
  write('new file', 'new');
  write('private', 'ignored by default');
  write('.gitignore', 'private\n');
  fs.symlinkSync('private', path.join(r.dir, 'linked'));
  fs.unlinkSync(path.join(r.dir, 'gone'));
  const state = () => [r.git('status', '--porcelain'), r.git('diff'), r.git('diff', '--cached'), r.git('rev-parse', 'HEAD')];
  const initial = state();
  const probe = ['--probe', 'app.sh:2=echo "@@LC@@ limit=$limit"'];
  assert.match(r.ok('trace', 'sh app.sh', ...probe), /limit=3/);
  const staged = r.ok('trace', 'test -f gone && test "$(cat staged)" = one && sh app.sh', '--staged', ...probe);
  assert.match(staged, /#1 limit=5/);
  assert.match(staged, /staged/);
  const working = r.ok('trace', 'test ! -f gone && test ! -f private && test -f "new file" && test "$(cat staged)" = two && sh app.sh', '--working', '--include', 'new file', ...probe);
  assert.match(working, /#1 limit=7/);
  assert.match(working, /working/);
  const baseline = r.ok('trace', 'sh app.sh', '--working', '--baseline', ...probe);
  assert.match(baseline, /Working snapshot: exit code 0/);
  assert.doesNotMatch(baseline, /as committed/i);
  for (const file of ['private', 'linked']) {
    assert.equal(r.call('trace', 'sh app.sh', '--working', '--include', file).code, 2);
  }
  assert.match(r.ok('trace', 'sh app.sh', '--working'), /\b7\b/);
  for (const args of [['--staged', '--working'], ['--working', '--ref', 'HEAD'], ['--working', '--include', '../bad'], ['--staged', '--include', 'private']]) {
    assert.equal(r.call('trace', 'sh app.sh', ...probe, ...args).code, 2);
  }
  assert.deepEqual(state(), initial);
});

test('replay a real fix with its regression test and allow an independent solution', t => {
  const r = project(t, { 'total.sh': 'echo 5\n' });
  const check = 'test "$(sh total.sh)" = 1 || { echo "FAIL count"; exit 1; }\n';
  const fix = r.commit({ files: { 'total.sh': 'echo 1\n', 'test file.sh': check }, message: 'original fix' });
  r.commit({ files: { 'total.sh': 'echo 8\n' } });
  const replay = ['drill', 'replay', 'sh "test file.sh"', '--fix', fix, '--test-file', 'test file.sh'];
  const out = r.ok(...replay);
  assert.doesNotMatch(out, /echo 1|original fix/);
  assert.match(out, /FAIL count/);
  const dir = path.join(r.home, '.learn-code/drills', r.shas[0].slice(0, 12), 'd1', 'my repo');
  assert.equal(fs.readFileSync(path.join(dir, 'total.sh'), 'utf8'), 'echo 5\n');
  assert.match(r.ok('drill', 'check', 'd1'), /Not fixed/);
  fs.writeFileSync(path.join(dir, 'test file.sh'), 'exit 0');
  assert.match(r.call('drill', 'check', 'd1').err, /test file/);
  fs.writeFileSync(path.join(dir, 'test file.sh'), check);
  fs.writeFileSync(path.join(dir, 'total.sh'), 'echo $((2 - 1))\n');
  const passed = r.ok('drill', 'check', 'd1');
  assert.match(passed, /Selected checks passed/);
  assert.doesNotMatch(passed, /original fix|drill reveal/);
  const pending = r.ok('progress', 'revisit');
  assert.match(pending, /d1.*checks passed.*answer hidden/);
  assert.doesNotMatch(pending, /total.sh|echo 1|original fix/);
  assert.match(r.ok('progress', 'revisit', '--learner', 'Another'), /No saved learning/);
  assert.match(r.ok('drill', 'reveal', 'd1', '--hints', '2'), /\+echo 1/);
  const done = r.ok('progress', 'revisit');
  assert.match(done, /d1.*checks passed.*answer shown.*2 hints/);
  assert.equal(done.match(/\bd1\b/g).length, 1);
  r.ok('progress', 'note', 'Try limits next');
  assert.match(r.ok('progress', 'revisit', '--show-notes'), /d1[\s\S]*Try limits next/);
  assert.match(r.ok('progress'), /d1/);
  r.ok('drill', 'clean', 'd1');
  assert.ok(!fs.existsSync(dir));
  assert.match(r.call(...replay, '--test-file', 'total.sh').err, /fail|change/);
  assert.match(r.call('drill', 'replay', 'exit 1', '--fix', fix, '--test-file', 'test file.sh').err, /fixed/);
  assert.equal(r.git('status', '--porcelain'), '');
});

test('personal setup and Markdown notes leave the project and global instructions alone', t => {
  const r = project(t, { 'app.sh': 'true' });
  for (let i = 0; i < 2; i++) r.ok('install');
  assert.equal(r.call('install', '--repo', '', '--force').code, 2);
  r.ok('install', '--force');
  for (const host of ['.agents', '.claude']) assert.ok(fs.existsSync(path.join(r.home, host, 'skills/learn-code/SKILL.md')));
  assert.ok(!fs.existsSync(path.join(r.home, '.claude/CLAUDE.md')));
  r.ok('progress', 'note', 'Retries count the first call.');
  r.ok('progress', 'note', 'Next: test a timeout.');
  const notes = r.ok('progress');
  assert.match(notes, /Retries count the first call\.[\s\S]*Next: test a timeout\./);
  assert.match(notes, /\.md/);
  assert.equal(r.git('status', '--porcelain'), '');
});

test('working snapshots identify omitted files without printing their contents', t => {
  const r = project(t, { '.gitignore': 'secret\n' });
  for (const name of ['secret', 'new.sh', 'intent.sh']) fs.writeFileSync(path.join(r.dir, name), 'sensitive value');
  r.git('add', '-N', 'intent.sh');
  for (const args of [['review'], ['review', '--predict'], ['trace', 'true', '--working']]) {
    const result = r.call(...args);
    assert.match(result.err, /new\.sh/);
    assert.match(result.err, /intent\.sh/);
    assert.doesNotMatch(result.err + result.out, /secret|sensitive value/);
  }
  assert.doesNotMatch(r.call('review', '--include', 'new.sh').err, /new\.sh/);
  assert.doesNotMatch(r.call('review', '--staged').err, /new\.sh/);
  assert.equal(r.call('review', '--ref').code, 2);
});

test('branch selection handles local commits, a stale local tip and divergence', t => {
  const r = project(t, { a: 'a' });
  const [base] = r.shas;
  const local = r.commit({ files: { a: 'b' } });
  r.git('update-ref', 'refs/remotes/origin/main', base);
  assert.ok(r.ok('review', '--ref', 'main').includes(local));
  r.git('branch', 'old', base);
  r.git('update-ref', 'refs/remotes/origin/old', local);
  assert.ok(r.ok('review', '--ref', 'old').includes(local));
  r.git('checkout', '-q', 'old');
  r.commit({ files: { a: 'c' } });
  assert.equal(r.call('review', '--ref', 'old').code, 2);
});

test('learners whose names share a filename slug have separate notes and assessments', t => {
  const r = project(t, { 'run.sh': 'true' });
  for (const [a, b] of [['小安', 'नमन'], ['Alex Kim', 'alex-kim']]) {
    r.ok('progress', 'note', 'Personal takeaway', '--learner', a);
    r.ok('progress', 'assess', 'state', '--task', 'restart', '--outcome', 'assisted', '--learner', a);
    assert.match(r.ok('progress', 'revisit', '--show-notes', '--learner', a), /Personal takeaway/);
    assert.match(r.ok('progress', 'revisit', '--show-notes', '--learner', b), /No saved learning/);
    assert.doesNotMatch(r.ok('progress', 'diagnose', '--learner', b), /restart/);
  }
});

test('existing progress stays readable for its named owner and damaged records survive', t => {
  const r = project(t, { 'run.sh': 'true' });
  const dir = path.join(r.home, '.learn-code', 'progress', 'sample-' + r.shas[0].slice(0, 12));
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, 'alex-kim.json');
  fs.writeFileSync(file, JSON.stringify({ learner: 'Alex Kim', sessions: [] }));
  fs.writeFileSync(path.join(dir, 'alex-kim.md'), 'Existing takeaway');
  assert.match(r.ok('progress', '--learner', 'Alex Kim'), /Existing takeaway/);
  assert.doesNotMatch(r.ok('progress', '--learner', 'Alex-Kim'), /Existing takeaway/);
  fs.writeFileSync(file, '{');
  const result = r.call('progress', 'assess', 'state', '--task', 'restart', '--outcome', 'assisted', '--learner', 'Alex Kim');
  assert.equal(result.code, 2);
  assert.equal(fs.readFileSync(file, 'utf8'), '{');
});
