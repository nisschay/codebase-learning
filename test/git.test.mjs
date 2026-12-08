import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { resolveCommit, assertRef, isPlainName } from '../src/git.mjs';
import { tempRepo } from './helpers.mjs';

test('refs that git would read as options are rejected', () => {
  assert.throws(() => assertRef('--upload-pack=touch x'), /invalid ref/);
  assert.throws(() => resolveCommit(os.tmpdir(), '-x'), /invalid ref/);
  assert.equal(assertRef('main'), 'main');
});

test('expressions resolve locally; plain names prefer the remote copy', (t) => {
  const remote = tempRepo([{ 'a': '1\n' }, { 'a': '2\n' }]);
  t.after(remote.cleanup);
  const clone = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-clone-'));
  t.after(() => fs.rmSync(clone, { recursive: true, force: true }));
  execFileSync('git', ['clone', '-q', remote.dir, clone]);
  const g = (...a) => execFileSync('git', ['-C', clone, ...a], { encoding: 'utf8' }).trim();
  for (const n of ['3', '4']) { fs.writeFileSync(path.join(clone, 'a'), n + '\n'); g('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', 'local ' + n); }
  const local = g('rev-parse', 'HEAD');
  assert.equal(resolveCommit(clone, 'HEAD~1'), g('rev-parse', 'HEAD~1'), 'HEAD~1 is the local parent, not origin/HEAD~1');
  assert.equal(resolveCommit(clone, 'HEAD'), local);
  assert.equal(resolveCommit(clone, 'main'), remote.commits[1], 'a branch name means the remote branch');
  assert.equal(resolveCommit(clone, 'no-such-branch'), null);
  assert.equal(isPlainName(clone, 'main'), true);
  assert.equal(isPlainName(clone, 'main~2'), false);
});
