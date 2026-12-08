// The player in a real browser: the layout check must pass for a normal storyboard and catch a title
// that cannot fit. The intro title in the screenshot that started this wrapped to three lines and ran into the chip.
import test from 'node:test';
import assert from 'node:assert/strict';
import { layoutCheck } from '../src/render.mjs';
import { prepare } from '../src/storyboard.mjs';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';

test('a long intro title fits in two lines and overlaps nothing', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0], { title: 'A week of changes in the Hukum chat backend' });
  Object.assign(sb, { kind: 'changes', label: 'changes 2026-11-30 → 2026-12-07' });
  assert.deepEqual(await layoutCheck(prepare(sb, r.dir)), []);
});

test('the layout check reports a title that cannot fit in two lines', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0], { title: 'An extremely long title '.repeat(12).trim() });
  const problems = await layoutCheck(prepare(sb, r.dir));
  assert.ok(problems.some((p) => /title/.test(p)), problems.join('\n'));
});

test('the layout check reports flow labels that spill out of their boxes', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  const labels = ['Notification dispatcher', 'Subscription resolver', 'Authentication', 'Persistence'];
  sb.scenes[1].say = 'The notification dispatcher hands work to the subscription resolver, then authentication runs, and persistence saves it.';
  sb.scenes[1].visual = { kind: 'flow', items: labels.map((label) => ({ label, note: 'a step', cue: label.toLowerCase() })) };
  const problems = await layoutCheck(prepare(sb, r.dir));
  assert.ok(problems.some((p) => /does not fit its box/.test(p)), problems.join('\n'));
});

test('the layout check reports a code card covering a question card', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes.splice(2, 0, { id: 'q', station: 'store', title: 'Quick check', code: [{ file: 'app/service.py', start: 1, end: 4 }], reveal: 'It runs them in order.',
    visual: { kind: 'question', prompt: 'In what order do the steps run?' }, say: 'Before going on, think about the order in which the steps run, and why.' });
  const problems = await layoutCheck(prepare(sb, r.dir));
  assert.ok(problems.some((p) => /code card covers/.test(p)), problems.join('\n'));
});

// Evidence visuals: what a real run printed, and what failed once lines were deleted.
const withEvidence = (commit, values2) => {
  const sb = storyboard(commit);
  const scene = (id, title, say, visual) => ({ id, station: 'send', title, code: [{ file: 'app/service.py', start: 1, end: 6 }], visual, say });
  const item = (label, value, cue) => ({ label, value, cue });
  sb.scenes.splice(2, 0,
    scene('v1', 'What it printed', 'First the run printed the asked list and the count, so we can see them.',
      { kind: 'values', run: 'ThreadManagementService test, no-match', items: [item('asked', '["bdqirlcyw","already-finished"]', 'asked list'), item('count', '2', 'the count'), item('error', 'null', 'so we can')] }),
    scene('v2', 'Same run, one change', 'Now the run printed a different asked list, while the count stays the same.',
      { kind: 'values', run: 'ThreadManagementService test, match', items: [item('asked', values2, 'different asked list'), item('count', '2', 'count stays')] }),
    scene('d1', 'Delete the lines', 'We deleted the lines and ran the tests. Two tests failed, so the lines are protected.',
      { kind: 'verdict', run: 'lines 1855 to 1860 deleted, 3 test files', before: '5 passed', after: '2 failed', fails: true, failing: ['renders the thread list', 'keeps the thread open after a reply'], verdict: 'Two tests need these lines', beforeCue: 'deleted the lines', afterCue: 'Two tests failed', verdictCue: 'protected' }),
    scene('d2', 'Delete other lines', 'We deleted the other lines and ran the tests. Everything still passed, so nothing protects them.',
      { kind: 'verdict', run: 'lines 40 to 52 deleted, 3 test files', before: '5 passed', after: '5 passed', fails: false, failing: [], verdict: 'No test needs these lines', beforeCue: 'deleted the other', afterCue: 'still passed', verdictCue: 'nothing protects' }));
  return sb;
};

test('values and verdict scenes pass the layout check, including a value that changed since an earlier scene', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = withEvidence(r.commits[0], '["bdqirlcyw"]');
  assert.deepEqual(await layoutCheck(prepare(sb, r.dir)), []);
});

test('the layout check reports a printed value that is absurdly long', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = withEvidence(r.commits[0], 'x'.repeat(400));
  const problems = await layoutCheck(prepare(sb, r.dir));
  assert.ok(problems.some((p) => /values visual is too tall/.test(p)), problems.join('\n'));
});

test('an item cued on the last words of the say is fully on screen before the voice stops', async (t) => {
  // Without the cap in cueAt, the check reports: "Hand off" is still appearing when the voice stops.
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes[1].say = 'The service validates the message, stores it, and finally hands it to the very last step of all.';
  sb.scenes[1].visual = { kind: 'checklist', items: [{ label: 'Validate', cue: 'validates' }, { label: 'Hand off', cue: 'all.' }] };
  assert.deepEqual(await layoutCheck(prepare(sb, r.dir)), []);
});
