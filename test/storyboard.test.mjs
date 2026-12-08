import test from 'node:test';
import assert from 'node:assert/strict';
import { validate, prepare, balanceQuiz, locate, marked } from '../src/storyboard.mjs';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';

test('a valid storyboard passes validate', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  assert.deepEqual(validate(storyboard(r.commits[0]), r.dir), []);
});

test('validate reports ranges past the end of the file, counting a trailing newline correctly', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes[1].code = [{ file: 'app/service.py', start: 28, end: 30 }];
  assert.deepEqual(validate(sb, r.dir), []);
  sb.scenes[1].code = [{ file: 'app/service.py', start: 29, end: 31 }];
  assert.match(validate(sb, r.dir).join('\n'), /out of range \(file has 30 lines\)/);
});

test('validate reports missing files, code-like narration and bad cues', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes[1].code = [{ file: 'app/nope.py', start: 1, end: 2 }];
  sb.scenes[1].say = 'The send_message function takes the chat ID and the text, then runs each step in order, one by one.';
  sb.scenes[1].visual.items[0].cue = 'not in the narration';
  const problems = validate(sb, r.dir).join('\n');
  assert.match(problems, /does not exist/);
  assert.match(problems, /code-like text/);
  assert.match(problems, /is not an exact phrase/);
});

test('balanceQuiz spreads right answers, keeps each answer with its item, and is stable', () => {
  const q = (n) => ({ id: 'q' + n, visual: { kind: 'question', prompt: '?', correct: 2, items: [{ label: 'wrong a' }, { label: 'right' }, { label: 'wrong b' }] } });
  const sb = { scenes: Array.from({ length: 6 }, (_, i) => q(i)) };
  balanceQuiz(sb);
  const positions = sb.scenes.map((s) => s.visual.correct);
  assert.ok(new Set(positions).size === 3, 'uses all three positions: ' + positions);
  for (const s of sb.scenes) assert.equal(s.visual.items[s.visual.correct - 1].label, 'right');
  const again = JSON.stringify(balanceQuiz(structuredClone(sb)));
  assert.equal(again, JSON.stringify(sb), 'running it twice changes nothing');
});

test('locate and marked follow folders to commits and highlight added lines', (t) => {
  const r = tempRepo([{ 'a.py': 'one\ntwo\n' }, { 'a.py': 'one\nnew\ntwo\n', 'b.py': 'fresh\n' }]);
  t.after(r.cleanup);
  const [base, head] = r.commits;
  const sb = { commit: head, trees: { base, head }, parents: { head: base } };
  assert.deepEqual(locate(sb, 'head/a.py'), { tree: 'head', commit: head, file: 'a.py' });
  assert.deepEqual(locate(sb, 'a.py'), { tree: null, commit: head, file: 'a.py' });
  assert.deepEqual(marked(r.dir, sb, 'head/a.py'), { kind: 'add', lines: [2], created: false });
  assert.equal(marked(r.dir, sb, 'head/b.py').created, true);
});

test('prepare builds excerpts with shared indentation removed and display text fixed', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes[1].code = [{ file: 'app/service.py', start: 2, end: 3 }];
  const data = prepare(sb, r.dir);
  assert.deepEqual(data.scenes[1].excerpt[0].lines, ['step_1 = handle(chat_id, 1)', 'step_2 = handle(chat_id, 2)']);
  assert.equal(data.scenes[1].visual.items[0].label, 'Take the chat ID');
  assert.ok(data.scenes.every((s) => s.dur > 0));
});

test('validate rejects code on scenes that draw a card where the code goes, and overlaps anywhere in a scene', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE, 'app/other.py': SERVICE });
  t.after(r.cleanup);
  const sb = storyboard(r.commits[0]);
  sb.scenes[0].code = [{ file: 'app/service.py', start: 1, end: 3 }];
  sb.scenes[1].code = [{ file: 'app/service.py', start: 1, end: 5 }, { file: 'app/other.py', start: 1, end: 2 }, { file: 'app/service.py', start: 3, end: 4 }];
  const problems = validate(sb, r.dir).join('\n');
  assert.match(problems, /title scenes show no code/);
  assert.match(problems, /ranges in app\/service\.py overlap/);
});
