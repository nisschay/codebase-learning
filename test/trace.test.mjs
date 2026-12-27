import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { MARK } from '../packages/core/src/evidence/probe.mjs';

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
  assert.match(out, /\*\*Probe 1 \(lib\/charge\.sh:4\) printed 2 times:\*\*\n\n```\n#1 amount=3 balance=10\n#2 amount=0 balance=10\n```/);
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
  assert.match(echo.out, /did not detect/);
  // A command that already fails as committed proves nothing.
  const broken = cli(['trace', 'sh test/missing.sh', '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.match(broken.out, /\*\*Inconclusive\*\*: the command already fails/);
  assert.equal(worktrees(r.dir), 1);
});


// A test runner that writes a JUnit-style report, as Gradle, pytest --junitxml and others do; the report holds what
// the tests printed, so a probe whose print the console never shows is still found.
const REPORT = `#!/bin/sh
. ./lib/charge.sh
out=$(charge 3 10 2>&1)
mkdir -p build/reports
cat > build/reports/TEST-charge.xml <<XML
<?xml version="1.0"?>
<testsuite name="charge"><testcase classname="ChargeTest" name="charges"><system-out><![CDATA[$out]]></system-out></testcase>
<testcase classname="ChargeTest" name="refuses zero"><failure message="expected refused"/></testcase></testsuite>
XML
echo "2 tests"
`;
const STALE = '<?xml version="1.0"?>\n<testsuite name="old"><testcase classname="Old" name="committed fixture"><failure message="x"/></testcase></testsuite>\n';

test('trace reads the reports this run wrote, and only those', (t) => {
  const r = fixtureRepo([{ files: { ...SH, 'test/report.sh': REPORT, 'test/fixtures/old.xml': STALE }, message: 'charge' }]);
  t.after(r.cleanup);
  const { code, out, err } = cli(['trace', 'sh test/report.sh', '--probe', `lib/charge.sh:8=echo "${MARK} left=$((balance - amount))"`], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /\*\*Probe 1 \(lib\/charge\.sh:8\) printed 1 time:\*\*[\s\S]*left=7/, 'the print kept out of the console is read from the report');
  assert.match(out, /ChargeTest > refuses zero/);
  assert.doesNotMatch(out, /committed fixture/, 'an XML file committed in the repo is not a report of this run');
  assert.equal(worktrees(r.dir), 1);
});

test('a probe inside the lines an edit replaces is refused, not silently deleted', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  const inside = cli(['trace', 'sh test/run.sh', '--edit', 'lib/charge.sh:4-7=', '--probe', `lib/charge.sh:5=echo "${MARK} x"`], { cwd: r.dir });
  assert.equal(inside.code, 2);
  assert.match(inside.err, /--probe lib\/charge\.sh:5 is inside the lines --edit lib\/charge\.sh:4-7 replaces/);
  const before = cli(['trace', 'sh test/run.sh', '--edit', 'lib/charge.sh:4-7=', '--probe', `lib/charge.sh:4=echo "${MARK} amount=$amount" >&2`], { cwd: r.dir });
  assert.match(before.out, /printed 2 times/, 'a probe on the first edited line goes in above the new lines');
  assert.equal(worktrees(r.dir), 1);
});

test('a scratch copy left by a killed run is removed by the next one; a live one is kept', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  // Other traces sweep the system temp folder and could remove the simulated
  // dead owner before git has finished adding its worktree.
  const tmp = path.dirname(r.dir);
  const leftover = (pid) => {
    const dir = fs.mkdtempSync(path.join(tmp, 'learn-code-scratch-'));
    fs.writeFileSync(path.join(dir, '.learn-code-owner'), String(pid));
    r.git('worktree', 'add', '--detach', '--quiet', path.join(dir, 'my repo'), 'HEAD');
    return dir;
  };
  const dead = spawnSync('true').pid;
  const stale = leftover(dead), mine = leftover(process.pid);
  assert.equal(worktrees(r.dir), 3);
  const { code, err } = cli(['trace', 'sh test/run.sh', '--probe', `lib/charge.sh:4=echo "${MARK} x"`], { cwd: r.dir, tmpdir: tmp });
  assert.equal(code, 0, err);
  assert.ok(!fs.existsSync(stale), 'the dead run\'s copy is gone');
  assert.ok(fs.existsSync(mine), 'a running process\'s copy is kept');
  assert.equal(worktrees(r.dir), 2, 'git forgot the dead copy too');
  r.git('worktree', 'remove', '--force', path.join(mine, 'my repo'));
  assert.equal(worktrees(r.dir), 1);
});

test('--cwd is a folder inside the repository', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  for (const [cwd, msg] of [['../elsewhere', /outside the repository/], ['nope', /not a folder in the repository/]]) {
    const res = cli(['trace', 'sh run.sh', '--cwd', cwd, '--probe', `lib/charge.sh:4=echo "${MARK} x"`], { cwd: r.dir });
    assert.equal(res.code, 2);
    assert.match(res.err, msg);
  }
  const ok = cli(['trace', 'sh run.sh', '--cwd', './test/', '--probe', `lib/charge.sh:4=echo "${MARK} x"`], { cwd: r.dir });
  assert.match(ok.out, /Exit code/);
  assert.equal(worktrees(r.dir), 1);
});

test('the checkout\'s virtualenv is linked into the scratch copy, so `.venv/bin/<tool>` runs there', (t) => {
  const r = shRepo();
  t.after(r.cleanup);
  // Not committed, like a real virtualenv: only the checkout has it.
  fs.mkdirSync(path.join(r.dir, '.venv', 'bin'), { recursive: true });
  fs.writeFileSync(path.join(r.dir, '.venv', 'pyvenv.cfg'), 'home = /usr/bin\n');
  fs.writeFileSync(path.join(r.dir, '.venv', 'bin', 'runtests'), '#!/bin/sh\nexec sh test/run.sh\n', { mode: 0o755 });
  const { code, out, err } = cli(['trace', '.venv/bin/runtests', '--probe', `lib/charge.sh:4=echo "${MARK} amount=$amount" >&2`], { cwd: r.dir });
  assert.equal(code, 0, err);
  assert.match(out, /printed 2 times/);
  assert.match(out, /Exit code 0/);
  assert.ok(fs.existsSync(path.join(r.dir, '.venv', 'bin', 'runtests')), 'the checkout\'s own virtualenv is untouched');
  assert.equal(worktrees(r.dir), 1);
});

test('workspace imports and build caches see the edited copy', t => {
  const r = fixtureRepo([{ files: { ...SH, 'package.json': '{}', 'lib/package.json': '{}' } }]);
  t.after(r.cleanup);
  const scope = path.join(r.dir, 'node_modules', '@shop');
  fs.mkdirSync(scope, { recursive: true });
  fs.symlinkSync('../../lib', path.join(scope, 'charge'));
  const command = 'test -f cache || cp node_modules/@shop/charge/charge.sh cache; . ./cache; charge 0 10 && exit 1; exit 0';
  const result = cli(['trace', command, '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.match(result.out, /changes make the command fail/);
  assert.equal(worktrees(r.dir), 1);
});

test('a zero shell status cannot hide a failing report or a long output tail', t => {
  const r = fixtureRepo([{ files: { ...SH, 'test/report.sh': REPORT } }]);
  t.after(r.cleanup);
  const plain = cli(['trace', 'sh test/report.sh | tail', '--working'], { cwd: r.dir });
  assert.match(plain.out, /ChargeTest > refuses zero/);
  const result = cli(['trace', 'grep -q refused lib/charge.sh || sh test/report.sh | tail', '--edit', 'lib/charge.sh:5=:', '--baseline'], { cwd: r.dir });
  assert.match(result.out, /ChargeTest > refuses zero/);
  assert.doesNotMatch(result.out, /Nothing failed|unpinned/);
  const long = cli(['trace', 'yes abc | head -n 1100000; echo END_MARKER; exit 1', '--working'], { cwd: r.dir });
  assert.match(long.out, /END_MARKER/);
  assert.equal(worktrees(r.dir), 1);
});
