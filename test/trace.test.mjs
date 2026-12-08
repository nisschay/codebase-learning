import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { MARK } from '../src/evidence/probe.mjs';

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
  assert.match(echo.out, /\*\*Nothing failed with the changes\.\*\*/);
  // A command that already fails as committed proves nothing.
  const broken = cli(['trace', 'sh test/missing.sh', '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.match(broken.out, /\*\*Inconclusive\*\*: the command already fails/);
  assert.equal(worktrees(r.dir), 1);
});

