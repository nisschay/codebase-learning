import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { cli, fixtureRepo, worktrees } from './evidence-helpers.mjs';

test('a lesson crosses two repositories, waits for a prediction and resumes without revealing later answers', t => {
  const a = fixtureRepo([{ files: { 'client.sh': 'echo send\n' } }]);
  const b = fixtureRepo([{ files: { 'server.sh': 'echo receive\n' } }]);
  t.after(a.cleanup);
  t.after(b.cleanup);
  const home = path.dirname(a.dir);
  const planFile = path.join(home, 'lesson.json');
  const plan = { title: 'Follow a request', challenge: 'Design a duplicate delivery test.', repositories: [
    { name: 'client', path: a.dir, commit: a.shas[0] }, { name: 'server', path: b.dir, commit: b.shas[0] },
  ], steps: [
    { question: 'What leaves the client?', explanation: 'Client answer', principle: 'Ownership moves at the boundary.', receipts: [{ repository: 'client', file: 'client.sh', line: 1 }] },
    { question: 'What receives it?', explanation: 'Server answer', receipts: [{ repository: 'server', file: 'server.sh', line: 1 }] },
  ] };
  fs.writeFileSync(planFile, JSON.stringify(plan));
  const run = (...args) => cli(['walkthrough', ...args], { home, cwd: a.dir });
  const start = run('start', planFile);
  assert.equal(start.code, 0, start.err);
  assert.match(start.out, /What leaves/);
  assert.doesNotMatch(start.out, /Client answer|Server answer|Ownership|duplicate delivery/);
  const id = /Lesson ([a-f0-9]+)/.exec(start.out)[1];
  assert.equal(run('show', '0000000000000000').code, 2);
  assert.equal(run('export', id, '--out', planFile).code, 2);
  assert.deepEqual(JSON.parse(fs.readFileSync(planFile)), plan);
  const next = run('next', id);
  assert.match(next.out, /Client answer/);
  assert.match(next.out, /Ownership moves/);
  assert.doesNotMatch(next.out, /duplicate delivery/);
  assert.match(next.out, /What receives/);
  assert.doesNotMatch(next.out, /Server answer/);
  assert.match(run('show', id).out, /What receives/);
  assert.match(run('changes', id).out, /No cited files changed/);
  a.commit({ files: { 'unrelated.sh': 'true' } });
  b.commit({ files: { 'server.sh': null } });
  const changes = run('changes', id);
  assert.equal(changes.code, 0, changes.err);
  assert.match(changes.out, /Step 2.*server.*server.sh.*removed/);
  assert.doesNotMatch(changes.out, /Step 1|Server answer|unrelated.sh/);
  assert.match(run('show', id).out, /What receives/);
  const shared = path.join(home, 'shared.json');
  assert.equal(run('export', id, '--out', shared).code, 0);
  const content = fs.readFileSync(shared, 'utf8');
  assert.doesNotMatch(content, /"path"|"index"|my repo/);
  assert.equal(JSON.parse(content).steps[0].principle, plan.steps[0].principle);
  assert.equal(run('start', shared, '--repo', 'client=' + a.dir).code, 2);
  const fresh = run('start', shared, '--repo', 'client=' + a.dir, '--repo', 'server=' + b.dir);
  assert.equal(fresh.code, 0, fresh.err);
  assert.match(fresh.out, /Step 1\/2/);
  assert.doesNotMatch(fresh.out, /Client answer|Server answer/);
  assert.match(run('next', id).out, /Server answer/);
  assert.match(run('show', id).out, /Complete[\s\S]*Design a duplicate delivery test/);
  plan.challenge = { private: true };
  fs.writeFileSync(planFile, JSON.stringify(plan));
  assert.equal(run('start', planFile).code, 2);
  delete plan.challenge;
  plan.steps[0].receipts[0].line = 99;
  fs.writeFileSync(planFile, JSON.stringify(plan));
  assert.equal(run('start', planFile).code, 2);
  assert.equal(worktrees(a.dir), 1);
  assert.equal(worktrees(b.dir), 1);
  assert.equal(a.git('status', '--porcelain'), '');
  assert.equal(b.git('status', '--porcelain'), '');
});

test('the public library lists symptoms without the solution and refuses another repository', t => {
  const r = fixtureRepo([{ files: { 'run.sh': 'true\n' } }]);
  t.after(r.cleanup);
  const run = (...args) => cli(['practice', ...args], { home: path.dirname(r.dir), cwd: r.dir });
  assert.match(run('list').out, /retries-off/);
  const show = run('show', 'retries-off');
  assert.equal(show.code, 0, show.err);
  assert.match(show.out, /five times/);
  assert.doesNotMatch(show.out, /if not self|26f719/);
  assert.equal(run('start', 'retries-off').code, 2);
  const sibling = run('show', 'retries-off-async');
  assert.equal(sibling.code, 0, sibling.err);
  assert.match(sibling.out, /await/);
  assert.doesNotMatch(sibling.out, /if not self|26f719/);
  assert.equal(worktrees(r.dir), 1);
});

test('pinned receipts reject a shadow remote ref and an empty file', t => {
  const r = fixtureRepo([{ files: { 'empty.sh': '', 'old.sh': 'echo old\n' } },
    { files: { 'new.sh': 'echo new\n' } }]);
  t.after(r.cleanup);
  const home = path.dirname(r.dir), file = path.join(home, 'pin.json');
  r.git('update-ref', 'refs/remotes/origin/' + r.shas[0], r.shas[1]);
  const plan = { title: 'Pinned', repositories: [{ name: 'repo', path: r.dir, commit: r.shas[0] }],
    steps: [{ question: 'Predict?', explanation: 'Answer', receipts: [{ repository: 'repo', file: 'new.sh', line: 1 }] }] };
  const run = () => cli(['walkthrough', 'start', file], { home, cwd: r.dir });
  fs.writeFileSync(file, JSON.stringify(plan));
  assert.equal(run().code, 2);
  plan.steps[0].receipts[0].file = 'empty.sh';
  fs.writeFileSync(file, JSON.stringify(plan));
  assert.equal(run().code, 2);
  plan.steps[0].receipts[0].file = 'old.sh';
  fs.writeFileSync(file, JSON.stringify(plan));
  assert.equal(run().code, 0);
  plan.steps[0].receipts[0] = null;
  fs.writeFileSync(file, JSON.stringify(plan));
  assert.equal(run().code, 2);
  assert.equal(worktrees(r.dir), 1);
});
