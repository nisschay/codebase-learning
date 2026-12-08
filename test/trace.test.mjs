import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { openRepo } from '../src/evidence/repo.mjs';
import { parseOps, applyOps, junitReports, probeHits, MARK } from '../src/evidence/probe.mjs';

// The fixture is a shell-script project: a language learn-code has no code for, which is the point. The agent writes
// the probe in the file's language; learn-code only puts it in a scratch copy, runs the command and collects.
const SH = {
  'lib/charge.sh': `charge() {
  amount=$1
  balance=$2
  if [ "$amount" -le 0 ]; then
    echo "refused"
    return 1
  fi
  echo $((balance - amount))
}
`,
  'test/run.sh': `#!/bin/sh
. ./lib/charge.sh
fail=0
[ "$(charge 3 10)" = "7" ] || { echo "FAIL charges"; fail=1; }
charge 0 10 >/dev/null && { echo "FAIL refuses zero"; fail=1; }
echo "done"
exit $fail
`,
};

const shRepo = () => fixtureRepo([{ files: SH, message: 'charge' }]);

test('a probe prints real values from the run, in any language, and the scratch copy is removed', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  const { code, out, err } = cli(['trace', 'sh test/run.sh', '--probe', `lib/charge.sh:4=echo "${MARK} amount=$amount balance=$balance" >&2`], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /^# Trace: `sh test\/run\.sh`/);
  assert.match(out, /Probe 1, before lib\/charge\.sh:4:\n\n```diff\n\+ {3}echo "\[\[learn-code p0\]\] amount=\$amount balance=\$balance" >&2\n {4}if \[ "\$amount" -le 0 \]; then\n```/, 'the probe takes the line\'s indentation');
  assert.match(out, /\*\*Probe 1 \(lib\/charge\.sh:4\) printed 2 times:\*\*\n\n```\namount=3 balance=10\namount=0 balance=10\n```/);
  assert.match(out, /Exit code 0 in/);
  assert.equal(worktrees(r.dir), 1, 'the scratch worktree is gone');
  assert.equal(fs.readFileSync(path.join(r.dir, 'lib', 'charge.sh'), 'utf8'), SH['lib/charge.sh'], 'the working tree is untouched');
});

test('--edit with --baseline is the fence: what fails only without the lines, and an unpinned guard', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  const guard = cli(['trace', 'sh test/run.sh', '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.equal(guard.code, 0, guard.err);
  assert.match(guard.out, /Deleted lib\/charge\.sh:4-7:\n\n```diff\n- {3}if \[ "\$amount" -le 0 \]; then/);
  assert.match(guard.out, /- As committed: exit code 0 in [\d.]+s\.\n- With the changes: exit code 1 in/);
  assert.match(guard.out, /\*\*The changes make the command fail\.\*\*[\s\S]*FAIL refuses zero/);
  // Removing the echo of "refused" breaks nothing the test checks: unpinned.
  const echo = cli(['trace', 'sh test/run.sh', '--edit', 'lib/charge.sh:5=:', '--baseline'], { cwd: r.dir });
  assert.match(echo.out, /\*\*Nothing failed with the changes\.\*\*/);
  // A command that already fails as committed proves nothing.
  const broken = cli(['trace', 'sh test/missing.sh', '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.match(broken.out, /\*\*Inconclusive\*\*: the command already fails/);
  assert.equal(worktrees(r.dir), 1);
});

test('a probe that never prints says why that may be, and a failing run shows the end of its output', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  const { out } = cli(['trace', 'sh test/run.sh; exit 3', '--probe', `lib/charge.sh:7=echo "${MARK} after return"`], { cwd: r.dir });
  assert.match(out, /\*\*Probe 1 \(lib\/charge\.sh:7\) never printed\.\*\* The command failed/);
  assert.match(out, /Exit code 3 in [\d.]+s\./);
  assert.match(out, /End of the output:\n\n```\ndone\n```/);
  assert.match(out, /run it with `--baseline` before teaching from the failure/);
  // A passing run that hid the print (most test runners do for passing tests) still shows how much ran.
  const quiet = cli(['trace', 'sh test/run.sh >/dev/null; echo "2 passed"', '--probe', `lib/charge.sh:4=echo "${MARK} hidden"`], { cwd: r.dir });
  assert.match(quiet.out, /never printed\.\*\* Either nothing the command ran reached that line, or the runner hid the output of passing tests/);
  assert.match(quiet.out, /Exit code 0 in [\d.]+s\.\n\nEnd of the output:\n\n```\n2 passed\n```/);
});

test('a command finds the tools installed in the checkout, the way its own scripts do', (t) => {
  const r = fixtureRepo([{ files: { ...SH, 'package.json': '{}\n', '.gitignore': 'node_modules\n' }, message: 'charge' }]);
  t.after(r.cleanup);
  const bin = path.join(r.dir, 'node_modules', '.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'runtests'), '#!/bin/sh\nexec sh test/run.sh\n', { mode: 0o755 });
  const { code, out, err } = cli(['trace', 'runtests', '--probe', `lib/charge.sh:4=echo "${MARK} amount=$amount" >&2`], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /printed 2 times:\*\*\n\n```\namount=3\namount=0\n```/);
});

test('JUnit XML reports written by the run are read for prints and failing tests', (t) => {
  const r = fixtureRepo([{ files: { ...SH, 'test/junit.sh': `#!/bin/sh
. ./lib/charge.sh
mkdir -p build/test-results
out=$(charge 3 10 2>&1)
cat > build/test-results/TEST-charge.xml <<XML
<?xml version="1.0"?>
<testsuite name="charge" tests="2">
  <testcase classname="billing.ChargeTest" name="charges"><system-out><![CDATA[$out]]></system-out></testcase>
  <testcase classname="billing.ChargeTest" name="refuses &amp; logs"><failure message="x">boom</failure></testcase>
</testsuite>
XML
exit 1
` } }]);
  t.after(r.cleanup);
  const { out } = cli(['trace', 'sh test/junit.sh', '--probe', `lib/charge.sh:8=echo "${MARK} left=$((balance - amount))"`], { cwd: r.dir });
  assert.match(out, /printed 1 time:\*\*\n\n```\n\[ChargeTest > charges\] left=7\n```/);
  assert.match(out, /Failing tests:\n- billing\.ChargeTest > refuses & logs/);
});

test('ops: indentation, several lines, a probe above an edit, and refusals', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  const repo = openRepo(r.dir);
  const ops = parseOps(repo, [`lib/charge.sh:4=echo "${MARK} a"`], ['lib/charge.sh:4-7=if [ "$amount" -lt 0 ]; then\n  return 1\nfi']);
  const text = applyOps(ops).get('lib/charge.sh').split('\n');
  assert.deepEqual(text.slice(3, 7), ['  echo "[[learn-code p0]] a"', '  if [ "$amount" -lt 0 ]; then', '  return 1', '  fi']);
  assert.throws(() => parseOps(repo, ['lib/charge.sh:4=echo hi']), /put @@LC@@ at the start/);
  assert.throws(() => parseOps(repo, [], ['lib/charge.sh:40=x']), /has 9 lines/);
  assert.throws(() => parseOps(repo, [], ['lib/charge.sh:2-4=x', 'lib/charge.sh:4=y']), /overlaps/);
  assert.throws(() => parseOps(repo, [`lib/charge.sh:2-3=echo "${MARK}"`]), /use --edit to replace a range/);
  assert.throws(() => parseOps(repo, [], []), /at least one --probe or --edit/);
  const two = cli(['trace', 'sh', 'test/run.sh', '--edit', 'lib/charge.sh:5=:'], { cwd: r.dir });
  assert.equal(two.code, 2);
  assert.match(two.err, /quote the whole command/);
});

test('reports: per-test output, suite-level output, entities, and lines the console already showed count once', (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code junit-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const res = path.join(dir, 'app', 'build', 'test-results');
  fs.mkdirSync(res, { recursive: true });
  fs.writeFileSync(path.join(res, 'TEST-a.OtpTest.xml'), `<?xml version="1.0"?>
<testsuite name="a.OtpTest" tests="2">
  <testcase name="verifies" classname="a.OtpTest"><system-out><![CDATA[[[learn-code p0]] code=12]]></system-out></testcase>
  <testcase name="rejects &amp; shows" classname="a.OtpTest"><failure message="expected:&lt;true&gt;">trace</failure></testcase>
  <system-out>[[learn-code p1]] loaded</system-out>
</testsuite>
`);
  fs.writeFileSync(path.join(res, 'old.xml'), '<testsuite><testcase name="old"/></testsuite>');
  fs.utimesSync(path.join(res, 'old.xml'), new Date(2000, 1, 1), new Date(2000, 1, 1));
  const reports = junitReports(dir, Date.now() - 60000);
  assert.deepEqual(reports.map((c) => [c.name, c.failed]), [['verifies', false], ['rejects & shows', true], [null, false]]);
  assert.deepEqual(probeHits('[[learn-code p0]] code=12\n', reports), [{ id: 0, value: 'code=12', test: null }, { id: 1, value: 'loaded', test: null }]);
});

test('retryOnLock retries a git lock failure and nothing else', async () => {
  const { retryOnLock } = await import('../src/evidence/scratch.mjs');
  let n = 0;
  const locked = () => { if (++n < 3) throw Object.assign(new Error('git failed'), { stderr: "fatal: Unable to create '/x/.git/index.lock': File exists" }); return 'ok'; };
  assert.equal(retryOnLock(locked, { waitMs: 1 }), 'ok');
  assert.equal(n, 3);
  n = 0;
  assert.throws(() => retryOnLock(() => { n++; throw new Error('fatal: bad revision'); }, { waitMs: 1 }), /bad revision/);
  assert.equal(n, 1);
});

test('a command the shell cannot find is reported as such, not as a probe that was not reached', (t) => {
  const r = fixtureRepo([{ files: { 'lib/a.sh': 'echo a\n' } }]);
  t.after(r.cleanup);
  const { out } = cli(['trace', 'no-such-runner test', '--probe', `lib/a.sh:1=echo "${MARK} x" >&2`], { cwd: r.dir });
  assert.match(out, /The shell could not find the command \(exit code 127\)\.\*\* Nothing ran/);
  assert.match(out, /never printed\*\*: the command did not run/);
  assert.doesNotMatch(out, /--baseline/);
});
