// Motion videos: the checks hold every claim to git and GitHub, and the page draws every kind inside the frame.
/* global window, document -- page.evaluate callbacks run in Chromium */
import test from 'node:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { pathToFileURL, fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { checkSpec, compare, timeline, clipFrames } from '../packages/media/src/motion.mjs';
import { layoutCheck } from '../packages/media/src/render.mjs';
import { tempRepo, SERVICE } from './helpers.mjs';

const PAGE = { page: 'motion/motion.html' };
const PRS = { 3: { number: 3, title: 'Cut down to the core', state: 'MERGED' }, 4: { number: 4, title: 'Fix trace', state: 'OPEN' } };
const gh = (_repo, n) => PRS[n] || null;

function repo() {
  return tempRepo([{ 'app/service.py': SERVICE }, { 'app/service.py': SERVICE.replace('step_3', 'step_three') + 'extra = 1\n' }]);
}

const launch = (commit) => ({
  title: 'A release', commit,
  scenes: [
    { id: 'hero', kind: 'hero', eyebrow: 'example', title: 'Example 1.0', subtitle: 'Faster sends.', chip: { label: 'EX', small: 'v1.0' } },
    { id: 'code', kind: 'statement', tone: 'ink', lines: ['Sends in order.', 'Every time.'], accent: 1, card: { type: 'code', file: 'app/service.py', start: 1, end: 4 } },
    { id: 'diff', kind: 'statement', tone: 'accent', lines: ['One small change.'], card: { type: 'diff', file: 'app/service.py', base: 'HEAD~1' } },
    { id: 'wipe', kind: 'wipe' },
    { id: 'speed', kind: 'metric', label: 'Time to send one message', metric: { before: { value: 14.75, unit: 's' }, after: { value: 12, unit: 'ms' }, source: 'app/service.py:2' } },
    { id: 'prs', kind: 'list', title: '1 merged PR', merged: true, items: [{ pr: 3, label: 'Core' }] },
    { id: 'outro', kind: 'outro', title: 'Example', subtitle: 'Try it today.', url: 'example.com', chip: { label: 'EX' } },
  ],
});

test('a launch spec reads its code, diff and PRs from git and GitHub, and every kind fits the frame', async (t) => {
  const r = repo();
  t.after(r.cleanup);
  const c = checkSpec(launch(r.commits[1]), { repo: r.dir, gh });
  assert.deepEqual(c.err, []);
  const byId = Object.fromEntries(c.scenes.map((s) => [s.id, s]));
  // Read at the spec's commit, the second one, where step 3 was renamed.
  assert.deepEqual(byId.code.card.lines, ['def send(chat_id, text):', '    step_1 = handle(chat_id, 1)', '    step_2 = handle(chat_id, 2)', '    step_three = handle(chat_id, 3)']);
  assert.deepEqual([byId.diff.card.added, byId.diff.card.removed], [2, 1]);
  assert.equal(byId.speed.metric.ratio, '1,229× faster');
  assert.deepEqual(byId.prs.items, ['Core']);
  assert.deepEqual(await layoutCheck({ title: 'x', scenes: timeline(c.scenes) }, PAGE), []);
});

test('claims that git and GitHub do not back are refused, with what to change', (t) => {
  const r = repo();
  t.after(r.cleanup);
  const bad = launch(r.commits[1]);
  bad.scenes[1].card.end = 99;
  bad.scenes[2].card.file = 'app/missing.py';
  bad.scenes[4].metric.source = 'it felt faster';
  bad.scenes[5].items = [{ pr: 4 }, { pr: 9 }];
  const { err } = checkSpec(bad, { repo: r.dir, gh });
  const has = (re) => assert.ok(err.some((e) => re.test(e)), `expected ${re} in:\n${err.join('\n')}`);
  has(/"code" card: app\/service.py:1-99 is out of range \(the file has 31 lines\)/);
  has(/"diff": app\/missing.py did not change/);
  has(/"speed": source "it felt faster" is not a PR/);
  has(/"prs": the list says merged, but PR #4 is open/);
  has(/"prs": item 2 cites PR #9, which was not found/);
  has(/"prs": the title says 1, but the list has 2 items/);
  const noCommit = checkSpec({ ...launch(null), commit: undefined }, { repo: r.dir, gh });
  assert.ok(noCommit.err.some((e) => /read at the spec's "commit"; add one/.test(e)));
});

test('compare puts both numbers in one unit and names the change', () => {
  assert.deepEqual(compare({ value: 52, unit: 's' }, { value: 13, unit: 's' }), { ratio: '4.0× faster', share: 0.25 });
  assert.equal(compare({ value: 2, unit: 'MB' }, { value: 3, unit: 'MB' }).ratio, '1.5× larger');
  assert.equal(compare({ value: 46, unit: 'authors' }, { value: 32, unit: 'authors' }).ratio, '1.4× lower');
  assert.equal(compare({ value: 1, unit: 's' }, { value: 1, unit: 'MB' }), null);
});

test('narration sets a scene\'s length and its phrases time the actions', (t) => {
  const r = repo();
  t.after(r.cleanup);
  const spec = { title: 'x', commit: r.commits[0], scenes: [{ id: 'a', kind: 'concept', say: 'First a circle. Then it moves.',
    objects: [{ id: 'c', type: 'circle', at: [0, 0], r: 1 }], actions: [{ do: 'create', target: 'c', at: 'a circle' }, { do: 'move', target: 'c', at: 'not said', to: [1, 0] }, { do: 'spin', target: 'c' }, { do: 'fadeIn', target: 'nope' }] }] };
  const { err } = checkSpec(spec, { repo: r.dir, gh });
  assert.deepEqual(err, [
    'scene 1 "a" action 2: at "not said" is not an exact phrase from the scene\'s say',
    'scene 1 "a" action 3: "do" must be one of create, write, fadeIn, fadeOut, move, shift, scale, color, indicate, set, count, transform, along, swap',
    'scene 1 "a" action 4: target "nope" is not an object id',
  ]);
  const [sc] = timeline(spec.scenes, { a: 6 });
  assert.ok(Math.abs(sc.dur - 7.1) < 1e-9);
});

test('a concept scene draws shapes, math, arrays, charts and code from the commit, and the layout check catches a shape off the frame', async (t) => {
  const r = repo();
  t.after(r.cleanup);
  const scene = { id: 'idea', kind: 'concept', dur: 6, objects: [
    { id: 'title', type: 'text', text: 'Backoff', at: [0, 3], size: 72 },
    { id: 'f', type: 'tex', tex: 'w = m \\cdot 2^{n-1}', at: [-4, 1.8], color: 'blue' },
    { id: 'arr', type: 'array', values: [1, 2, 4], at: [-4, 0], labels: [1, 2, 3] },
    { id: 'ax', type: 'axes', at: [3, 0], w: 6, h: 4, x: [0, 6, 1], y: [0, 32, 8] },
    { id: 'p', type: 'plot', axes: 'ax', fn: 'x => 2 ** (x - 1)', range: [1, 6] },
    { id: 'cap', type: 'line', axes: 'ax', from: [0, 20], to: [6, 20], color: 'yellow' },
    { id: 'dot', type: 'dot', at: [0, 0], color: 'yellow' },
    { id: 'src', type: 'code', file: 'app/service.py', start: 1, end: 2, at: [0, -2.2] },
  ], actions: [
    { do: 'write', target: 'title', at: 0 }, { do: 'fadeIn', target: 'f', at: 0.2 }, { do: 'create', target: 'arr', at: 0.4 },
    { do: 'create', target: 'ax', at: 0.6 }, { do: 'create', target: 'p', at: 1 }, { do: 'create', target: 'cap', at: 1 },
    { do: 'along', target: 'dot', plot: 'p', x: [1, 4], at: 2 }, { do: 'swap', target: 'arr', i: 0, j: 2, at: 3 }, { do: 'fadeIn', target: 'src', at: 1 },
  ] };
  const c = checkSpec({ title: 'x', commit: r.commits[0], scenes: [scene] }, { repo: r.dir, gh });
  assert.deepEqual(c.err, []);
  const data = { title: 'x', scenes: timeline(c.scenes) };
  assert.deepEqual(await layoutCheck(data, PAGE), []);

  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(new URL('../packages/media/motion/motion.html', import.meta.url).href);
  await page.addStyleTag({ url: import.meta.resolve('katex/dist/katex.min.css') });
  await page.addScriptTag({ url: import.meta.resolve('katex/dist/katex.min.js') });
  assert.ok(await page.evaluate(() => window.fontsReady()));
  assert.deepEqual(await page.evaluate(() => window.captionCues('It waits 3.5 seconds. Read app.js.').map(c => c.text)),
    ['It waits 3.5 seconds.', 'Read app.js.']);
  await page.evaluate((d) => window.init(d), data);
  const at = (time) => page.evaluate((x) => {
    window.renderAt(x);
    const cells = [...document.querySelectorAll('.cell')].map((e) => Math.round(e.getBoundingClientRect().left));
    return { cells, katex: !!document.querySelector('.katex'), code: document.querySelector('.ob.code').textContent };
  }, time);
  const before = await at(2.9), after = await at(5.9);
  assert.ok(before.katex);
  assert.match(before.code, /def send\(chat_id, text\):/);
  // The swap moved the first cell to where the last one was, and the last to the first.
  assert.equal(after.cells[0], before.cells[2]);
  assert.equal(after.cells[2], before.cells[0]);
  // Rendering is a pure function of time: going back gives the same frame.
  assert.deepEqual(await at(2.9), before);

  const off = { ...scene, objects: [...scene.objects, { id: 'far', type: 'circle', at: [7, 0], r: 1, visible: true }] };
  const problems = await layoutCheck({ title: 'x', scenes: timeline(checkSpec({ title: 'x', commit: r.commits[0], scenes: [off] }, { repo: r.dir, gh }).scenes) }, PAGE);
  assert.ok(problems.some((p) => /idea: .* runs outside the frame/.test(p)), problems.join('\n'));
});

test('a custom scene draws its own SVG, and an error in it is reported, not rendered', async () => {
  const ok = { id: 'c', kind: 'custom', dur: 2, draw: 'return `<circle cx="${960 + 400 * p}" cy="540" r="80" fill="${lib.col(\'blue\')}"/>`;' };
  assert.deepEqual(checkSpec({ title: 'x', scenes: [ok] }).err, []);
  assert.deepEqual(await layoutCheck({ title: 'x', scenes: timeline([ok]) }, PAGE), []);
  const broken = { ...ok, draw: 'return nope.x;' };
  const problems = await layoutCheck({ title: 'x', scenes: timeline([broken]) }, PAGE);
  assert.ok(problems.some((p) => /^c: nope is not defined/.test(p)), problems.join('\n'));
});

test('a clip card plays a video one frame per frame, and a missing file or a long range is refused', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion clip '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const clip = (card) => ({ title: 'x', scenes: [{ id: 'c', kind: 'statement', lines: ['A clip.'], card: { type: 'clip', label: 'demo', ...card } }] });
  fs.writeFileSync(path.join(dir, 'in.mp4'), '');
  assert.match(checkSpec(clip({ file: 'gone.mp4', from: 0, to: 1 }), { baseDir: dir }).err.join(), /clip file gone\.mp4 does not exist/);
  assert.match(checkSpec(clip({ file: 'in.mp4', from: 0, to: 11 }), { baseDir: dir }).err.join(), /at most 10 seconds apart/);
  const ok = checkSpec(clip({ file: 'in.mp4', from: 0, to: 1 }), { baseDir: dir });
  assert.deepEqual(ok.err, []);
  assert.equal(ok.scenes[0].card.file, path.join(dir, 'in.mp4'));

  // The page shows frame k at 0.6 s + k / fps into the scene, and waits for it to load.
  const frames = [0, 1, 2].map((k) => {
    const f = path.join(dir, `f${k}.svg`);
    fs.writeFileSync(f, `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><text x="10" y="90">${k}</text></svg>`);
    return pathToFileURL(f).href;
  });
  const data = { title: 'x', scenes: timeline([{ ...ok.scenes[0], card: { ...ok.scenes[0].card, frames, width: 320, height: 180 } }]) };
  assert.deepEqual(await layoutCheck(data, PAGE), []);
  const browser = await chromium.launch();
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(new URL('../packages/media/motion/motion.html', import.meta.url).href);
  await page.evaluate((d) => window.init(d), data);
  const shown = (time) => page.evaluate(async (x) => { await window.renderAt(x); const i = document.querySelector('.card.clip img'); return [i.src.split('/').pop(), i.complete, i.naturalWidth]; }, time);
  assert.deepEqual(await shown(0.3), ['f0.svg', true, 320]);
  assert.deepEqual(await shown(0.6 + 1.5 / 30), ['f1.svg', true, 320]);
  assert.deepEqual(await shown(3), ['f2.svg', true, 320]);
  assert.deepEqual(await shown(0.3), ['f0.svg', true, 320]);
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0;
test('clip frames are cut from the video once, at 30 per second, and reused', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion clip '));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'in.mp4');
  spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=size=640x360:rate=25:duration=2', '-pix_fmt', 'yuv420p', file]);
  const cache = path.join(dir, 'cache');
  const a = clipFrames({ file, from: 0.5, to: 1.5 }, cache);
  assert.equal(a.frames.length, 30);
  assert.deepEqual([a.width, a.height], [1280, 720]);
  fs.rmSync(fileURLToPath(a.frames[0]));
  // A second call trusts the finished cache rather than cutting again.
  assert.equal(clipFrames({ file, from: 0.5, to: 1.5 }, cache).frames.length, 29);
});

test('the shipped launch example works without a repository or a GitHub login', async () => {
  const spec = JSON.parse(fs.readFileSync(new URL('../packages/media/motion/examples/launch-learn-code.json', import.meta.url)));
  const checked = checkSpec(spec, { repo: null });
  assert.deepEqual(checked.err, []);
  assert.deepEqual(await layoutCheck({ ...spec, scenes: timeline(checked.scenes) }, PAGE), []);
});
