import test from 'node:test';
import assert from 'node:assert/strict';
import { validate } from '../packages/media/src/storyboard.mjs';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';

test('a valid storyboard passes validate', (t) => {
  const r = tempRepo({ 'app/service.py': SERVICE });
  t.after(r.cleanup);
  assert.deepEqual(validate(storyboard(r.commits[0]), r.dir), []);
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


test('a short demo has a compact route, a small code budget and a dedicated prompt', async () => {
  const { limitsFor, schemaFor, researchPrompt, DEFAULT_BRIEF } = await import('../packages/media/src/learning.mjs');
  const brief = { ...DEFAULT_BRIEF, depth: 'short' };
  const { scenes, stations } = JSON.parse(schemaFor(brief)).properties;
  assert.deepEqual([scenes.minItems, scenes.maxItems, stations.minItems, stations.maxItems], [5, 6, 2, 4]);
  assert.ok(limitsFor(brief).codeLines < limitsFor(DEFAULT_BRIEF).codeLines);
  const prompt = researchPrompt(brief, { question: 'Why?', repo: 'test', ref: 'HEAD', commit: '0123456789' });
  assert.match(prompt, /90 to 115 spoken words/);
  assert.match(prompt, /2 to 4 stations/);
});
