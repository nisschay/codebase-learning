import { execFileSync } from 'node:child_process';
import path from 'node:path';
import test from 'node:test';
import assert from 'node:assert/strict';
import { fixtureRepo, cli } from './evidence-helpers.mjs';

const CHARGE_V1 = 'def charge(amount, balance):\n    return balance - amount\n';
const CHARGE_V2 = 'def charge(amount, balance):\n    if amount <= 0:\n        raise ValueError("amount must be positive")\n    if amount > balance:\n        return None\n    return balance - amount\n';
const TEST_PY = (mod) => `import unittest\nfrom billing.${mod} import charge\n\n\nclass ChargeTest(unittest.TestCase):\n    def test_rejects_zero(self):\n        with self.assertRaises(ValueError):\n            charge(0, 10)\n\n    def test_charges(self):\n        self.assertEqual(charge(3, 10), 7)\n`;

function billingRepo() {
  return fixtureRepo([
    { files: { 'billing/__init__.py': '', 'billing/charge.py': CHARGE_V1, 'tests/test_charge.py': TEST_PY('charge') }, author: 'Ada', message: 'charge a balance' },
    { files: { 'billing/charge.py': CHARGE_V2 }, author: 'Grace', message: 'refuse zero and overdrawn charges\n\nA zero charge made an empty invoice that support had to void by hand.\nRefs PAY-42.' },
    { files: { 'billing/charge.py': null, 'billing/charging.py': CHARGE_V2, 'tests/test_charge.py': TEST_PY('charging') }, author: 'Ada', message: 'rename charge module' },
  ]);
}

test('why follows the lines through a rename to the commit that explains them', (t) => {
  const r = billingRepo();
  t.after(r.cleanup);
  const { code, out, err } = cli(['why', 'billing/charging.py:2-3'], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /^# Why: billing\/charging\.py:2-3/);
  assert.match(out, /2 {2}\s*if amount <= 0:/);
  assert.match(out, /## Commits that touched these lines \(1, newest first\)/);
  assert.match(out, /Grace: refuse zero and overdrawn charges/);
  assert.match(out, /A zero charge made an empty invoice that support had to void by hand/);
  assert.match(out, /PR text not fetched: the repository has no origin remote/);
  assert.match(out, /ticket keys mentioned \(not fetched; look them up in your tracker\): PAY-42/);
  assert.doesNotMatch(out, /## Tests/, 'why reads no code: tests are found by running without the lines');
  assert.match(out, /learn-code trace "<the test command>" --edit 'billing\/charging\.py:2-3=' --baseline/);
  assert.match(out, /Wrote these lines: Grace \(1\)/);
  assert.match(out, /Limits of the evidence/);
  assert.doesNotMatch(out, /History explains nothing/);
});


test('history limits are visible and a subject can document the reason', t => {
  const r = fixtureRepo([{ files: { 'run.sh': 'echo ok' }, message: 'Use ok because the client checks that exact text' },
    { files: { 'other': 'x' }, author: 'Grace' }]);
  t.after(r.cleanup);
  const why = cli(['why', 'run.sh:1', '--no-gh'], { cwd: r.dir });
  assert.match(why.out, /because the client/);
  assert.doesNotMatch(why.out, /explains nothing/);
  const cwd = path.join(path.dirname(r.dir), 'shallow');
  execFileSync('git', ['clone', '-q', '--no-local', '--depth=1', r.dir, cwd]);
  for (const args of [['why', 'run.sh:1', '--no-gh'], ['map'], ['who', 'run.sh', '--no-gh']]) {
    const result = cli(args, { cwd });
    assert.match(result.out, /shallow/i, result.err);
    assert.doesNotMatch(result.out, /created the file|Knowledge held by one|Ask first:/);
  }
});
