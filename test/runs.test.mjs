// The run styles (worked example, what breaks without it) put real runs on screen. Each `learn-code trace` run is
// logged while the storyboard is written, and a scene that shows one must match its log: the values it printed,
// the tests as committed and without the lines, and exactly the lines it deleted.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fixtureRepo, cli } from './evidence-helpers.mjs';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';
import { validate, loadRuns, prepare } from '../packages/media/src/storyboard.mjs';
import { MARK } from '../packages/core/src/evidence/probe.mjs';

const SH = {
  'lib/charge.sh': 'charge() {\n  amount=$1\n  balance=$2\n  if [ "$amount" -le 0 ]; then\n    echo "refused"\n    return 1\n  fi\n  echo $((balance - amount))\n}\n',
  'test/run.sh': '#!/bin/sh\n. ./lib/charge.sh\nfail=0\n[ "$(charge 3 10)" = "7" ] || { echo "FAIL charges"; fail=1; }\ncharge 0 10 >/dev/null && { echo "FAIL refuses zero"; fail=1; }\necho "2 checks done"\nexit $fail\n',
};

test('with LEARN_CODE_TRACE_LOG set, each trace run is logged under its own id and says which', (t) => {
  const r = fixtureRepo([{ files: SH }]);
  const log = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-runs-'));
  t.after(() => { r.cleanup(); fs.rmSync(log, { recursive: true, force: true }); });
  process.env.LEARN_CODE_TRACE_LOG = log;
  t.after(() => { delete process.env.LEARN_CODE_TRACE_LOG; });
  const probe = cli(['trace', 'sh test/run.sh', '--probe', `lib/charge.sh:4=echo "${MARK} amount=$amount" >&2`], { cwd: r.dir });
  assert.match(probe.out, /This run is logged as `t1`/);
  const fence = cli(['trace', 'sh test/run.sh', '--edit', 'lib/charge.sh:4-7=', '--baseline'], { cwd: r.dir });
  assert.match(fence.out, /This run is logged as `t2`/);
  assert.match(fence.out, /Lines only the run with the changes printed that mention a failure[^]*FAIL refuses zero/, 'no test report: the failing test is found in the output');
  const runs = loadRuns(log);
  assert.deepEqual(runs.t1.hits.map((h) => h.value), ['amount=3', 'amount=0']);
  assert.equal(runs.t1.before, null);
  assert.deepEqual([runs.t2.before.code, runs.t2.result.code], [0, 1]);
  assert.deepEqual(runs.t2.ops, [{ kind: 'edit', file: 'lib/charge.sh', start: 4, end: 7, code: '' }]);
  assert.deepEqual(runs.t2.result.failLines, ['FAIL refuses zero']);
});

// A storyboard about app/service.py with one evidence scene in the middle, checked against the given runs.
function withScene(visual, code = [{ file: 'app/service.py', start: 2, end: 4 }]) {
  const r = tempRepo({ 'app/service.py': SERVICE });
  const sb = storyboard(r.commits[0]);
  sb.scenes.splice(2, 0, { id: 'ev', station: 'store', title: 'What the run showed', code, visual,
    say: 'The run printed the chat ID it was given, then the step count. As committed five passed, and without the lines two failed, so a test needs them.' });
  return { r, sb };
}
const RUNS = {
  // Probe 1 printed the asked list twice, probe 2 printed the same list under another name once.
  t1: { id: 't1', ops: [{ kind: 'probe', file: 'app/service.py', start: 3, end: 3 }, { kind: 'probe', file: 'app/service.py', start: 4, end: 4 }], before: null, result: { code: 0, timedOut: false, failed: [], tail: '5 passed' },
    hits: [{ probe: 1, value: 'asked=["a","b"]' }, { probe: 2, value: 'returned=["a","b"]' }, { probe: 1, value: 'asked=["c"]' }] },
  t2: { id: 't2', ops: [{ kind: 'edit', file: 'app/service.py', start: 2, end: 4, code: '' }], hits: [], before: { code: 0, timedOut: false, failed: [], tail: '5 passed' }, result: { code: 1, timedOut: false, failed: ['test_send_twice', 'test_order'], tail: '2 failed, 3 passed' } },
};

test('a verdict scene must agree with its run: pass or fail, failing tests, counts, and the cut lines', (t) => {
  const visual = { kind: 'verdict', trace: 't2', run: 'lines deleted', before: '5 passed', after: '2 failed', fails: true, failing: ['test_send_twice'], verdict: 'Two tests need these lines',
    beforeCue: 'five passed', afterCue: 'two failed', verdictCue: 'a test needs them' };
  const { r, sb } = withScene(visual, [{ file: 'app/service.py', start: 2, end: 4, cut: true }]);
  t.after(r.cleanup);
  assert.deepEqual(validate(sb, r.dir, undefined, RUNS), []);
  const wrong = (patch, re) => { const saved = structuredClone(sb.scenes[2]); Object.assign(sb.scenes[2].visual, patch); assert.match(validate(sb, r.dir, undefined, RUNS).join('\n'), re); sb.scenes[2] = saved; };
  wrong({ fails: false }, /run t2 fails with the lines deleted, so fails must be true/);
  wrong({ failing: ['test_retry'] }, /"test_retry" is not a test that failed in run t2/);
  wrong({ after: '3 failed' }, /after says "3 failed", which is not in run t2's output/);
  sb.scenes[2].code[0].end = 5;
  assert.match(validate(sb, r.dir, undefined, RUNS).join('\n'), /app\/service\.py:2-5 is shown as cut but run t2 did not delete exactly those lines/);
  sb.scenes[2].code[0].end = 4;
  const ex = prepare(sb, r.dir).scenes[2].excerpt[0];
  assert.deepEqual([ex.kind, ex.tag, ex.marks.every(Boolean)], ['del', 'deleted in the run', true]);
});


test('a values item shows what its probe printed, and a change only when that probe printed something else later', (t) => {
  const scene = (id, items) => ({ id, station: 'store', title: 'Printed', code: [{ file: 'app/service.py', start: 2, end: 4 }],
    visual: { kind: 'values', trace: 't1', run: 'the send test', items: items.map(([label, probe, hit]) => ({ label, probe, hit, cue: 'printed' })) }, say: 'The run printed what was asked, and then it printed the list it returned to the caller.' });
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  // Same label, another probe (not a change); then probe 1 again, at its second print (a change).
  sb.scenes.splice(2, 0, scene('a', [['asked', 1, 1], ['returned', 2, 1]]), scene('b', [['asked', 2, 1], ['asked later', 1, 2]]));
  assert.deepEqual(validate(sb, r.dir, undefined, RUNS), []);
  const items = prepare(sb, r.dir, {}, RUNS).scenes.slice(2, 4).flatMap((sc) => sc.visual.items.map((it) => [it.value, it.was ?? null]));
  assert.deepEqual(items, [['asked=["a","b"]', null], ['returned=["a","b"]', null], ['returned=["a","b"]', null], ['asked=["c"]', 'asked=["a","b"]']]);
  sb.scenes[2].visual.items[0].hit = 3;
  assert.match(validate(sb, r.dir, undefined, RUNS).join('\n'), /cites probe 1 #3, which run t1 never printed \(probe 1 printed 2 times, probe 2 printed 1 times\)/);
});
