import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fixtureRepo } from './evidence-helpers.mjs';
import { prSource, changesSource } from '../packages/media/src/sources.mjs';
import { readLesson } from '../packages/media/src/read.mjs';
import { checkSpec } from '../packages/media/src/motion.mjs';

function project(t) {
  const r = fixtureRepo([{ files: { '.gitattributes': 'tests export-ignore\n', 'tests/t': 'test', 'app/a': 'start\n' } },
    { files: { 'app/a': 'changed\n', 'café': 'test' } }, { files: { 'app/b': 'b\nb\nb\n' } }]);
  t.after(r.cleanup);
  r.git('branch', 'mid', r.shas[1]);
  r.git('branch', 'base', r.shas[0]);
  return { ...r, tmp: path.dirname(r.dir) };
}

test('a PR with a new target or description uses current evidence at the same head', t => {
  const r = project(t);
  const p = { number: 1, headRefOid: r.shas[2], baseRefName: 'mid', headRefName: 'main', state: 'OPEN',
    author: { login: 'test' }, createdAt: '2026-01-01', body: 'old' };
  prSource(r.dir, [p], r.tmp);
  const src = prSource(r.dir, [{ ...p, baseRefName: 'base', body: 'current rationale' }], r.tmp);
  assert.match(fs.readFileSync(path.join(src.dir, 'PRS.md'), 'utf8'), /current rationale/);
  assert.match(fs.readFileSync(path.join(src.dir, 'diffs/pr-1.diff'), 'utf8'), /app\/a/);
  assert.ok(fs.existsSync(path.join(src.dir, 'repo/tests/t')));
});

test('changes include non-ASCII filenames, export-ignore files and the first commit', t => {
  const r = project(t);
  for (const range of ['base..main', '9999d']) {
    const src = changesSource(r.dir, 'HEAD', range, r.tmp);
    for (const file of ['head/café', 'repo/tests/t']) assert.ok(fs.existsSync(path.join(src.dir, file)), file);
    if (range === '9999d') assert.ok(fs.existsSync(path.join(src.dir, 'head/tests/t')));
  }
});

test('a diff card counts all files from the branch point', t => {
  const r = project(t);
  r.git('checkout', '-q', 'base');
  r.commit({ files: { 'app/unrelated': 'a\nb\n' } });
  const result = checkSpec({ title: 'Folder', commit: r.shas[2], scenes: [
    { id: 'change', kind: 'statement', lines: ['Change'], card: { type: 'diff', file: 'app', base: 'base' } },
  ] }, { repo: r.dir });
  assert.deepEqual(result.err, []);
  assert.equal(result.scenes[0].card.added, 4);
  assert.equal(result.scenes[0].card.removed, 1);
});

test('a reading page preserves shell questions and does not publish git names', async t => {
  const r = project(t);
  r.git('config', 'user.name', 'Personal Name');
  const question = 'How do $$ and $& work?';
  let prompt;
  const page = await readLesson({ run: r.tmp, repoPath: r.dir, repoName: 'sample', ref: 'HEAD', commit: r.shas[2],
    question, brief: { depth: 'short', audience: 'new-eng' }, log() {},
    claude: async text => {
      prompt = text;
      return { structured_output: { title: 'Small', why: 'Check', next: [], glossary: [], summary: ['Done'], sections: [
        { title: 'A', why: 'Read', file: 'app/a', id: 'a', start: 1, end: 1, notes: [{ start: 1, end: 1, text: 'Change.' }],
          check: { q: 'Result?', options: ['a','b','c'].map(text => ({ text, right: text === 'a', why: 'Because.' })) } },
      ] } };
    } });
  assert.ok(prompt.includes(question));
  assert.doesNotMatch(fs.readFileSync(page, 'utf8'), /Personal Name|\bAda\b|D\.learner/);
});

test('rerendering silent stills clears stale media only in this run', t => {
  const r = project(t);
  const run = path.join(r.tmp, 'runs/demo');
  fs.mkdirSync(run, { recursive: true });
  const files = ['video.mp4', 'captions.srt', 'transcript.md'];
  for (const file of files) fs.writeFileSync(path.join(run, file), 'old');
  const spec = { title: 'Demo', scenes: [{ id: 'welcome', kind: 'statement', lines: ['Hello'] }] };
  const res = spawnSync(process.execPath, ['packages/media/bin/learn-code-media.mjs', 'motion', '-', '--no-video'],
    { env: { ...process.env, LEARN_CODE_HOME: r.tmp }, input: JSON.stringify(spec), encoding: 'utf8' });
  assert.equal(res.status, 0, res.stderr);
  for (const file of files) assert.ok(!fs.existsSync(path.join(run, file)), file);
  assert.ok(fs.readdirSync(path.join(run, 'stills')).length);
});

test('output slugs cannot escape the runs folder and reading mode rejects video flags', t => {
  const r = project(t);
  const cli = (...args) => spawnSync(process.execPath, ['packages/media/bin/learn-code-media.mjs', ...args],
    { env: { ...process.env, LEARN_CODE_HOME: r.tmp }, encoding: 'utf8' });
  const bad = cli('motion', 'packages/media/motion/examples/launch-learn-code.json', '--slug', '../outside', '--check-only');
  assert.equal(bad.status, 2, bad.stderr);
  for (const args of [['--no-video'], ['--quiz'], ['--revise', 'shorten'], ['--style', 'tour']]) {
    const result = cli('learn', '--repo', r.dir, '--mode', 'read', '--question', 'Where?', '--dry-run', ...args);
    assert.equal(result.status, 2, result.stderr);
    assert.ok(result.stderr.includes(args[0]));
  }
});
