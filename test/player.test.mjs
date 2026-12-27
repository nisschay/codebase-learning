// The player in a real browser: the layout check must pass for a normal storyboard and catch a title
// that cannot fit. The intro title in the screenshot that started this wrapped to three lines and ran into the chip.
/* global window, document, getComputedStyle -- page.evaluate callbacks run in Chromium */
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { layoutCheck } from '../packages/media/src/render.mjs';
import { prepare } from '../packages/media/src/storyboard.mjs';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';

test('intro, chapter, quiz and plain-words labels stay inside the card padding and above its content', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(new URL('../packages/media/player/player.html', import.meta.url).href);
  assert.ok(await page.evaluate(() => window.fontsReady()));
  assert.deepEqual(await page.evaluate(() => window.captionCues('It waits 3.5 seconds. Read app.js.').map(c => c.text)),
    ['It waits 3.5 seconds.', 'Read app.js.']);
  for (const style of ['tour', 'example', 'breaks']) {
    const sb = { ...storyboard(r.commits[0]), brief: { style } };
    sb.scenes.splice(1, 0, { id: 'chapter', station: 'send', title: 'How sending works', chapter: 'Sending', code: [],
      visual: { kind: 'chapter', items: [{ label: 'Read the input' }, { label: 'Send the message' }] },
      say: 'First we read the input, then send the message.' },
    { id: 'quiz', station: 'send', title: 'Check your understanding', code: [],
      visual: { kind: 'question', prompt: 'What happens first?', items: [{ label: 'Read' }, { label: 'Send' }], answer: 'Read', correct: 0 },
      say: 'Which step happens first?', reveal: 'We read the input before sending.' },
    { id: 'plain', station: 'send', title: 'What changes', code: [], aside: 'The message is sent once, even when the user taps twice.',
      visual: { kind: 'checklist', items: [{ label: 'Sent once' }, { label: 'Taps ignored' }] },
      say: 'Now the message is sent once, and a second tap is ignored.' });
    sb.stations = [{ id: 'send', label: 'A long first stop' }, { id: 'store', label: 'A long last stop' }];
    const data = prepare(sb, r.dir);
    await page.evaluate(d => window.init(d), data);
    // Station labels stay inside the page margins, even at the two ends of the line.
    const edges = await page.evaluate(() => [...document.querySelectorAll('.slab')].map(l => {
      const range = document.createRange(); range.selectNodeContents(l); const b = range.getBoundingClientRect(); return [b.left, b.right];
    }));
    for (const [left, right] of edges.filter(([l, r]) => r > l)) assert.ok(left >= 120 && right <= 1800, `${style}: station label at ${left}..${right} runs past the margins`);
    let start = 0;
    for (const sc of data.scenes.slice(0, 4)) {
      const geometry = await page.evaluate(time => {
        window.renderAt(time);
        const card = [...document.querySelectorAll('.qcard,.side')].find(e => e.closest('.scene').style.display !== 'none');
        const label = card.firstElementChild, next = label.nextElementSibling;
        const c = card.getBoundingClientRect(), l = label.getBoundingClientRect(), n = next.getBoundingClientRect();
        const css = getComputedStyle(card);
        return { left: Math.round(l.left - c.left), top: Math.round(l.top - c.top),
          paddingLeft: parseFloat(css.paddingLeft), paddingTop: parseFloat(css.paddingTop), below: n.top >= l.bottom };
      }, start + sc.dur - 0.01);
      assert.equal(geometry.left, geometry.paddingLeft, `${style} ${sc.id}: label left inset`);
      assert.equal(geometry.top, geometry.paddingTop, `${style} ${sc.id}: label top inset`);
      assert.ok(geometry.below, `${style} ${sc.id}: content overlaps label`);
      start += sc.dur;
    }
  }
});

test('a long intro title fits in two lines and overlaps nothing', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0], { title: 'A week of changes in the Hukum chat backend' });
  Object.assign(sb, { kind: 'changes', label: 'changes 2026-11-30 → 2026-12-07' });
  assert.deepEqual(await layoutCheck(prepare(sb, r.dir)), []);
});

// The run looks: what a real run printed (values) and what failed once lines were deleted (verdict), in both looks.
const RUNS = {
  t1: { id: 't1', cmd: 'pytest tests/test_service.py -k send', ops: [{ kind: 'probe', file: 'app/service.py', start: 2 }, { kind: 'probe', file: 'app/service.py', start: 3 }],
    hits: [{ probe: 1, value: 'asked=["bdqirlcyw","already-finished"]' }, { probe: 2, value: 'count=2' }, { probe: 1, value: 'asked=["bdqirlcyw"]' }] },
  t2: { id: 't2', cmd: 'pytest tests/test_service.py', ops: [], hits: [] },
};
const withEvidence = (commit, style) => {
  const sb = { ...storyboard(commit), brief: { style } };
  const scene = (id, title, say, visual) => ({ id, station: 'send', title, code: [{ file: 'app/service.py', start: 1, end: 6 }], visual, say });
  sb.scenes.splice(2, 0,
    scene('v1', 'What it printed', 'First the run printed the asked list and the count, so we can see them.',
      { kind: 'values', trace: 't1', run: 'the send test, first call', items: [{ label: 'asked', probe: 1, hit: 1, cue: 'asked list' }, { label: 'count', probe: 2, hit: 1, cue: 'the count' }] }),
    scene('v2', 'Same run, one change', 'Later the same print showed a shorter asked list, with the finished task gone.',
      { kind: 'values', trace: 't1', run: 'the send test, second call', items: [{ label: 'asked', probe: 1, hit: 2, cue: 'shorter asked list' }, { label: 'count', probe: 2, hit: 1, cue: 'finished task' }] }),
    scene('d1', 'Delete the lines', 'We deleted the lines and ran the tests. Two tests failed, so the lines are protected.',
      { kind: 'verdict', trace: 't2', guard: 'Step one', run: 'lines 1 to 6 deleted, service tests', before: '5 passed', after: '3 passed, 2 failed', fails: true, failing: ['renders the thread list', 'keeps the thread open after a reply'], verdict: 'Two tests need these lines', beforeCue: 'deleted the lines', afterCue: 'Two tests failed', verdictCue: 'protected' }),
    scene('d2', 'Delete other lines', 'We deleted the other lines and ran the tests. Everything still passed, so nothing protects them.',
      { kind: 'verdict', trace: 't2', guard: 'Step two', run: 'lines 40 to 52 deleted, service tests', before: '5 passed', after: '5 passed', fails: false, failing: [], verdict: 'No test needs these lines', beforeCue: 'deleted the other', afterCue: 'still passed', verdictCue: 'nothing protects' }));
  return sb;
};

test('values and verdict scenes pass the layout check in both run looks', async (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  for (const style of ['example', 'breaks']) {
    const data = prepare(withEvidence(r.commits[0], style), r.dir, {}, RUNS);
    assert.equal(data.look, style);
    assert.deepEqual(data.scenes[3].visual.items.map((it) => [it.value, it.was ?? null]), [['asked=["bdqirlcyw"]', 'asked=["bdqirlcyw","already-finished"]'], ['count=2', null]]);
    assert.deepEqual(await layoutCheck(data), [], style);
  }
});
