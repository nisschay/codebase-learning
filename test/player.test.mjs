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
