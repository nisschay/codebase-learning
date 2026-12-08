import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseTranscript, receipts, gradeTurn } from '../evals/grade.mjs';

const line = (o) => JSON.stringify(o);
const STREAM = [
  line({ type: 'system', subtype: 'init', session_id: 's1' }),
  line({ type: 'assistant', message: { content: [{ type: 'text', text: 'Let me look.' }, { type: 'tool_use', name: 'Bash', input: { command: 'learn-code map' } }] } }),
  line({ type: 'user', message: { content: [{ type: 'tool_result', content: '# Repo map' }] } }),
  line({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Read', input: { file_path: '/x/app/Main.kt' } }] } }),
  'not json',
  line({ type: 'result', subtype: 'success', result: 'It starts in `app/Main.kt:3` (see Main.kt:1-2).\n\nWhat do you expect `start()` to do first?', total_cost_usd: 0.12, session_id: 's1' }),
].join('\n');

function tree(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code grade-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'app'));
  fs.writeFileSync(path.join(root, 'app', 'Main.kt'), 'fun main() {\n  start()\n}\n');
  return { root, files: ['app/Main.kt'] };
}

test('a transcript gives the bash commands, the final reply, the cost and the session', () => {
  const t = parseTranscript(STREAM);
  assert.deepEqual(t, { sessionId: 's1', commands: ['learn-code map'], reply: t.reply, cost: 0.12, error: null });
  assert.match(t.reply, /^It starts in/);
  assert.equal(parseTranscript(line({ type: 'result', subtype: 'error_max_budget_usd', result: '' })).error, 'error_max_budget_usd');
});

test('receipts must point at a real file and a line inside it; URLs are not receipts', (t) => {
  const { root, files } = tree(t);
  const rs = receipts('Read app/Main.kt:2, Main.kt:1-3, app/Main.kt:9, Gone.kt:1, see http://localhost.dev:8080 and v1.2', root, files);
  assert.deepEqual(rs.map((r) => [r.text, r.ok]), [['app/Main.kt:2', true], ['Main.kt:1-3', true], ['app/Main.kt:9', false], ['Gone.kt:1', false]]);
  assert.match(rs[2].why, /line 9 is past the end of app\/Main\.kt/);
  const deep = ['app/src/main/java/nav/Host.kt', 'lib/nav/Host.kt'];
  // These files are not on disk, so `why` names the files each path matched.
  const why = (text) => receipts(text, root, deep).map((r) => r.why);
  assert.deepEqual(why('app/.../nav/Host.kt:1, …/nav/Host.kt:2, other/.../Host.kt:3'), [
    'line 1 is past the end of app/src/main/java/nav/Host.kt',
    'line 2 is past the end of app/src/main/java/nav/Host.kt, lib/nav/Host.kt',
    'no such file',
  ]);
});

test('a turn passes only when every expectation holds', (t) => {
  const { root, files } = tree(t);
  const turn = parseTranscript(STREAM);
  const good = gradeTurn(turn, { ran: ['learn-code map'], receipts: 2, asks: true, maxWords: 40, mentions: ['start\\(\\)'] }, { root, files });
  assert.deepEqual(good.fails, []);
  const bad = gradeTurn(turn, { ran: ['learn-code why'], notRan: ['map'], receipts: 3, maxWords: 5, mentions: ['ViewModel'] }, { root, files });
  assert.deepEqual(bad.fails, [
    'never ran a command matching /learn-code why/',
    'ran `learn-code map`, which matches /map/',
    '2 real path:line receipts; expected at least 3',
    `the reply is ${good.words} words; at most 5 (ask first, explain after)`,
    'the reply never mentions /ViewModel/i',
  ]);
  const lecture = gradeTurn({ ...turn, reply: 'It starts in app/Main.kt:1. That is all.' }, { asks: true }, { root, files });
  assert.deepEqual(lecture.fails, ['the reply does not end by asking the learner something']);
  const closing = gradeTurn({ ...turn, reply: 'What runs first?\n\nGuess before you look.\n\nOr say "just tell me".' }, { asks: true }, { root, files });
  assert.deepEqual(closing.fails, [], 'a question above a closing line still counts');
});
