import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { cli, fixtureRepo, worktrees } from './evidence-helpers.mjs';

test('prepare is local and publication passes an explicit commit and attachments to gh without a shell', t => {
  const r = fixtureRepo([{ files: { 'run.sh': 'true\n' } }]);
  t.after(r.cleanup);
  const base = path.dirname(r.dir), bin = path.join(base, 'bin'), log = path.join(base, 'args.json');
  fs.mkdirSync(bin);
  const fake = path.join(bin, 'gh');
  fs.writeFileSync(fake, '#!' + process.execPath + '\n' + "const fs=require('node:fs');fs.writeFileSync(process.env.ARG_LOG,JSON.stringify(process.argv.slice(2)));console.log('created');");
  fs.chmodSync(fake, 0o755);
  const report = path.join(base, 'review $(touch unwanted).md'), video = path.join(base, 'demo.mp4');
  fs.writeFileSync(report, '# Verified change\n\n![Demo](./demo.mp4)\n');
  fs.writeFileSync(video, 'fixture');
  const args = ['artifact', '--pr', 'https://github.com/example/project/pull/12', '--file', report, '--commit', r.shas[0], '--attach', video];
  const env = { ...process.env, PATH: bin + path.delimiter + process.env.PATH, ARG_LOG: log };
  const run = extra => spawnSync(process.execPath, [path.resolve('packages/core/bin/learn-code.mjs'), ...args, ...extra], { cwd: r.dir, env, encoding: 'utf8' });
  const prepared = run([]);
  assert.equal(prepared.status, 0, prepared.stderr);
  const data = JSON.parse(prepared.stdout);
  assert.equal(data.status, 'prepared');
  assert.equal(fs.existsSync(log), false);
  const published = run(['--publish']);
  assert.equal(published.status, 0, published.stderr);
  assert.deepEqual(JSON.parse(fs.readFileSync(log, 'utf8')), data.args);
  assert.equal(data.args[data.args.indexOf('--commit') + 1], r.shas[0]);
  assert.ok(data.args.includes(video));
  assert.ok(!fs.existsSync(path.join(r.dir, 'unwanted')));
  fs.writeFileSync(fake, '#!/bin/sh\necho "created report"\necho "preview disabled" >&2\nexit 1\n');
  const refused = run(['--publish']);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /preview disabled/);
  assert.match(refused.stderr, /created report/);
  assert.equal(worktrees(r.dir), 1);
});

test('artifact validation refuses ambiguous targets, missing commits and attachments on HTML', t => {
  const r = fixtureRepo([{ files: { 'lesson.html': '<p>Learn</p>', 'report.md': '# Report', 'empty.md': '' } }]);
  t.after(r.cleanup);
  const run = args => cli(['artifact', ...args], { cwd: r.dir, home: path.dirname(r.dir) });
  const base = ['--pr', 'https://github.com/example/project/pull/12', '--file', 'lesson.html', '--commit', r.shas[0]];
  assert.equal(run(base).code, 0);
  for (const extra of [['--commit', 'HEAD'], ['--pr', 'https://github.com.evil/example/project/pull/12'], ['--attach', 'report.md'], ['--name', '123'], ['--file', 'empty.md']]) {
    assert.equal(run([...base, ...extra]).code, 2);
  }
  assert.equal(r.git('status', '--porcelain'), '');
});
