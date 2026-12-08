import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtureRepo, cli } from './evidence-helpers.mjs';
import { cleanPrBody, parseCard } from '../src/evidence/why.mjs';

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
  assert.match(out, /Written explanations exist: 1 commit message with a body/);
  assert.doesNotMatch(out, /History explains nothing/);
});

test('why says plainly when history explains nothing, and accepts a path from a subfolder', (t) => {
  const r = fixtureRepo([{ files: { 'lib/limits.js': 'export const MAX = 37;\n' }, message: 'init' }]);
  t.after(r.cleanup);
  const { code, out } = cli(['why', 'limits.js:1'], { cwd: path.join(r.dir, 'lib') });
  assert.equal(code, 0);
  assert.match(out, /have not changed since lib\/limits\.js was created/);
  assert.match(out, /\*\*History explains nothing here\.\*\*/);
  assert.equal(cli(['why', 'lib/limits.js:5'], { cwd: r.dir }).code, 2, 'a line past the end is a usage error');
  assert.equal(cli(['why', 'nope.js:1'], { cwd: r.dir }).code, 2);
});

test('docs that name the file, or the names the agent passes, are listed with their lines', (t) => {
  const r = billingRepo();
  t.after(r.cleanup);
  r.commit({ files: { 'docs/adr/0003-charges.md': '# Charges\n\nWe refuse zero charges in `charging` because of PAY-42.\n', 'docs/notes.md': 'The charge() function is old.\n' }, message: 'docs' });
  const plain = cli(['why', 'billing/charging.py:2-3'], { cwd: r.dir }).out;
  assert.match(plain, /## Written down elsewhere[\s\S]*`docs\/adr\/0003-charges\.md` \(`charging`\)[\s\S]*docs\/adr\/0003-charges\.md:3 We refuse zero charges/);
  assert.doesNotMatch(plain, /docs\/notes\.md/);
  const named = cli(['why', 'billing/charging.py:2-3', '--names', 'charge'], { cwd: r.dir }).out;
  assert.match(named, /`docs\/notes\.md` \(`charge`\)/);
});

test('a rationale card is saved against the lines and flagged once they change', (t) => {
  const r = billingRepo();
  t.after(r.cleanup);
  const saved = cli(['why', 'billing/charging.py:2-3', '--card', '-'], { cwd: r.dir, input: '## Why\nZero charges made empty invoices (PAY-42).\n' });
  assert.equal(saved.code, 0, saved.err);
  const file = path.join(r.dir, '.learn-code', 'why', 'billing-charging.py-L2-3.md');
  const card = parseCard(fs.readFileSync(file, 'utf8'));
  assert.equal(card.file, 'billing/charging.py');
  assert.equal(card.commit, r.shas[2]);
  assert.match(cli(['why', 'billing/charging.py:3'], { cwd: r.dir }).out, /## Saved rationale cards[\s\S]*the lines are unchanged since[\s\S]*Zero charges made empty invoices/);
  r.commit({ files: { 'billing/charging.py': CHARGE_V2.replace('amount <= 0', 'amount < 0') }, message: 'allow zero' });
  assert.match(cli(['why', 'billing/charging.py:2'], { cwd: r.dir }).out, /the lines CHANGED since it was written/);
});

test('PR templates: comments, unticked boxes and empty headings say nothing', () => {
  assert.equal(cleanPrBody('<!-- fill me -->\n## Summary\nFixes the race.\n## Checklist\n- [ ] tests\n## Notes\n'), '## Summary\nFixes the race.');
});
