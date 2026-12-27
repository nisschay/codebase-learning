/* global document */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { shareFiles } from '../packages/media/src/share.mjs';

test('review captures the selected change without moving the branch or index', t => {
  const r = fixtureRepo([{ files: { 'call.sh': 'echo 3\n' } }]);
  t.after(r.cleanup);
  const home = path.dirname(r.dir);
  const run = (...args) => cli(args, { home, cwd: r.dir });
  fs.writeFileSync(path.join(r.dir, 'call.sh'), 'echo 5\n');
  r.git('add', 'call.sh');
  fs.writeFileSync(path.join(r.dir, 'call.sh'), 'echo 7\n');
  const status = r.git('status', '--porcelain'), index = r.git('diff', '--cached');
  const staged = run('review', '--staged');
  assert.equal(staged.code, 0, staged.err);
  assert.match(staged.out, /\+echo 5/);
  assert.doesNotMatch(staged.out, /\+echo 7/);
  const predict = run('review', '--predict');
  assert.equal(predict.code, 0, predict.err);
  assert.match(predict.out, /call.sh/);
  assert.doesNotMatch(predict.out, /echo 7|echo 3/);
  const captured = /Reviewed commit: ([a-f0-9]+)/.exec(predict.out)[1];
  const base = /Base commit: ([a-f0-9]+)/.exec(predict.out)[1];
  const outside = cli(['review', '--predict', '--repo', r.dir], { home, cwd: home });
  assert.equal(outside.code, 0, outside.err);
  assert.ok(outside.out.includes("--repo '" + r.dir + "'"));
  const reveal = run('review', '--ref', captured, '--base', base);
  assert.match(reveal.out, /\+echo 7/);
  const working = run('review');
  assert.match(working.out, /\+echo 7/);
  const commit = /Reviewed commit: ([a-f0-9]+)/.exec(working.out)[1];
  assert.match(run('trace', 'sh call.sh', '--ref', commit).out, /\b7\b/);
  assert.equal(run('review', '--ref', 'HEAD', '--working').code, 2);
  assert.equal(r.git('status', '--porcelain'), status);
  assert.equal(r.git('diff', '--cached'), index);
  assert.equal(worktrees(r.dir), 1);
});

test('revision uses personal Markdown and never changes the repository', t => {
  const r = fixtureRepo([{ files: { 'call.sh': 'true\n' } }]);
  t.after(r.cleanup);
  const run = (...args) => cli(args, { home: path.dirname(r.dir), cwd: r.dir });
  assert.match(run('progress', 'revisit').out, /No saved learning/);
  assert.equal(run('progress', 'note', 'Predict a timeout next.').code, 0);
  const result = run('progress', 'revisit');
  assert.equal(result.code, 0, result.err);
  assert.doesNotMatch(result.out, /Predict a timeout next/);
  assert.match(run('progress', 'revisit', '--show-notes').out, /Predict a timeout next/);
  assert.match(result.out, /from memory/);
  assert.equal(r.git('status', '--porcelain'), '');
});

test('shared lessons work offline on mobile, hide answers and omit private state', async t => {
  const r = fixtureRepo([{ files: { 'call.sh': 'echo ok\n' } }]);
  t.after(r.cleanup);
  const home = path.dirname(r.dir), planFile = path.join(home, 'lesson.json'), out = path.join(home, 'share.html');
  const title = 'Predict </script><script>document.title="bad"</script>';
  const plan = { title, challenge: 'Find a different caller.', repositories: [{ name: 'app', path: r.dir, commit: r.shas[0] }],
    steps: [
      { question: 'What happens?', explanation: 'First answer', privateField: 'REMOVE_ME', receipts: [{ repository: 'app', file: 'call.sh', line: 1 }] },
      { question: 'What if it fails?', explanation: 'Second answer', principle: 'A stop policy controls the next call.', receipts: [{ repository: 'app', file: 'call.sh', line: 1 }] },
    ] };
  fs.writeFileSync(planFile, JSON.stringify(plan));
  const run = (...args) => cli(['walkthrough', ...args], { home, cwd: r.dir });
  const start = run('start', planFile);
  assert.equal(start.code, 0, start.err);
  const id = /Lesson ([a-f0-9]+)/.exec(start.out)[1];
  const before = run('show', id).out;
  assert.equal(run('export', id, '--out', out).code, 0);
  const html = fs.readFileSync(out, 'utf8');
  assert.ok(!html.includes(r.dir));
  assert.ok(!html.includes('REMOVE_ME'));
  assert.equal(run('show', id).out, before);
  assert.notEqual(run('export', id, '--out', out).code, 0);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, offline: true });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(new URL('file://' + out).href);
  assert.equal(await page.title(), title);
  assert.equal(await page.locator('#answer').isVisible(), false);
  await page.locator('#prediction').fill('It succeeds.');
  await page.locator('#reveal').click();
  assert.equal(await page.locator('#explanation').innerText(), 'First answer');
  await page.locator('summary').click();
  assert.match(await page.locator('#receipts').innerText(), /call.sh:1/);
  assert.ok((await page.locator('#receipts').innerText()).includes(r.shas[0]));
  await page.locator('#next').click();
  assert.equal(await page.locator('#question').innerText(), 'What if it fails?');
  assert.equal(await page.locator('#answer').isVisible(), false);
  assert.doesNotMatch(await page.locator('body').innerText(), /stop policy|different caller/);
  await page.locator('#reveal').click();
  assert.match(await page.locator('body').innerText(), /stop policy[\s\S]*different caller/);
  assert.equal(await page.locator('#receipts').isVisible(), false);
  await page.locator('#back').click();
  assert.doesNotMatch(await page.locator('body').innerText(), /stop policy|different caller/);
  assert.equal(await page.locator('#prediction').inputValue(), 'It succeeds.');
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= 375), true);
  await page.screenshot({ path: '/tmp/learn-code-shared-lesson.png', fullPage: true });
  assert.deepEqual(errors, []);
  assert.equal(worktrees(r.dir), 1);
});

test('subtitle timing leaves the question pause empty and exports readable text', t => {
  const r = fixtureRepo([{ files: { 'app.sh': 'true\n' } }]);
  t.after(r.cleanup);
  shareFiles({ title: 'Retries', scenes: [{
    title: 'Predict', say: 'What happens on failure?', reveal: 'The first error returns.',
    lead: 2, audio: 8, sayEnd: .25, revealAt: .75, dur: 11,
  }] }, r.dir);
  const srt = fs.readFileSync(path.join(r.dir, 'captions.srt'), 'utf8');
  assert.match(srt, /00:00:02,000 --> 00:00:04,000/);
  assert.match(srt, /00:00:08,000 --> 00:00:10,000/);
  assert.match(fs.readFileSync(path.join(r.dir, 'transcript.md'), 'utf8'), /The first error returns/);
});
