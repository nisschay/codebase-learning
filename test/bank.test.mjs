import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';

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

