import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { gradeTurn, receipts, parseTranscript } from '../evals/grade.mjs';

function tree(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code grade-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, 'app'));
  fs.writeFileSync(path.join(root, 'app', 'Main.kt'), 'fun main() {\n  start()\n}\n');
  return { root, files: ['app/Main.kt'] };
}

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

test('a direct answer can finish without a quiz', t => {
  const context = tree(t);
  const grade = reply => gradeTurn({ reply, commands: [] }, { asks: false }, context).pass;
  assert.equal(grade('It runs once.'), true);
  assert.equal(grade('It runs once. What do you think happens next?'), false);
});

test('a challenge can describe the symptom without revealing the repair', t => {
  const context = tree(t);
  const grade = reply => gradeTurn({ reply, commands: [] }, { hides: ['if not self[.]enabled'] }, context).pass;
  assert.equal(grade('A failing call ran five times with retries off.'), true);
  assert.equal(grade('Add if not self.enabled before the loop.'), false);
});

test('teaching cases reject plausible wrong answers even with real citations and commands', t => {
  const context = tree(t);
  const { cases } = JSON.parse(fs.readFileSync(new URL('../evals/cases.json', import.meta.url)));
  const guard = cases.find(c => c.id === 't3code-background-wait').turns[2].expect;
  const coverage = statement => gradeTurn({ reply: 'Antigravity #51045 Main.kt:1. ' + statement,
    commands: ['learn-code why', 'learn-code trace test --baseline'] }, guard, context).pass;
  assert.equal(coverage('None of the tests I ran covers this check.'), true);
  assert.equal(coverage('All the tests I ran cover this check.'), false);
  const onboarding = cases.find(c => c.id === 't3code-background-wait').turns[0].expect;
  const opening = commands => gradeTurn({ reply: 'What do you expect when a task has finished?', commands }, onboarding, context).pass;
  assert.equal(opening([]), false);
  assert.equal(opening(['learn-code map']), true);
  const grade = (id, index, reply, commands = [], traces = []) => {
    const c = cases.find(c => c.id === 'tenacity-' + id);
    return gradeTurn({ reply, commands }, c.turns[index].expect, { ...context, commit: c.commit, traces }).pass;
  };
  assert.equal(grade('explain', 0, 'Four total calls. The first is free and you get 3 retries (Main.kt:1).'), false);
  assert.equal(grade('explain', 0, 'Three calls in all, counting the first (Main.kt:1).'), true);
  assert.equal(grade('explain', 0, 'stop_after_attempt(3) counts attempts, so you get **two** total calls (Main.kt:1).'), false);
  assert.equal(grade('explain', 0, 'Three total calls, not four calls (Main.kt:1).'), true);
  const motion = 'learn-code-media motion --repo . --slug example ';
  const check = motion + '--check-only --json {}';
  const render = motion + '--json {}';
  const video = 'Video saved as video.mp4 (Main.kt:1).';
  assert.equal(grade('motion', 0, video, [check]), false);
  assert.equal(grade('motion', 0, video, [render]), false);
  assert.equal(grade('motion', 0, video, [check, render]), true);
  const revisit = ['learn-code progress revisit'];
  assert.equal(grade('revisit', 1, 'The answer is 3 total calls and 2 retries.', revisit), false);
  assert.equal(grade('revisit', 1, 'Three calls total, two retries. Ready?', revisit), false);
  assert.equal(grade('revisit', 1, 'How many retries and total calls do you expect?', revisit), true);
  const revealed = ['learn-code drill reveal d1 --hints 2', ...revisit];
  assert.equal(grade('replay', 1, '| Hints | 2 |\nNo passing edit.', revealed), true);
  assert.equal(grade('replay', 1, '| Hints | 20 |\nNo passing edit.', revealed), false);
  assert.equal(grade('replay', 1, '12 hints and no passing edit.', revealed), false);
  const commands = ["learn-code trace 'python -m pytest' --edit 'tenacity/stop.py:97=return retry_state.attempt_number > self.max_attempt_number' --baseline"];
  const trace = { commit: cases.find(c => c.id === 'tenacity-fence').commit,
    ops: [{ kind: 'edit', file: 'tenacity/stop.py', start: 97, end: 97, code: 'return retry_state.attempt_number > self.max_attempt_number' }],
    before: { code: 0 }, result: { code: 1, failed: ['test_stop_after_attempt'] } };
  const reply = 'The edit fails test_stop_after_attempt at equality (Main.kt:1).';
  assert.equal(grade('fence', 1, 'The tests still pass, including test_stop_after_attempt (Main.kt:1).', commands, [trace]), false);
  assert.equal(grade('fence', 1, 'You predicted the tests still pass, but ' + reply, commands, [trace]), true);
  assert.equal(grade('fence', 1, reply, commands), false);
  for (const invalid of [{ commit: 'other' }, { before: { code: 1 } }, { ops: [] }, { ops: [{ ...trace.ops[0], code: 'return 1 > 0' }] }, { result: { code: 0 } },
    { result: { code: 1, tail: 'unrelated AssertionError' } }, { result: { code: 1, timedOut: true, failed: ['test_stop_after_attempt'] } }]) {
    assert.equal(grade('fence', 1, reply, commands, [{ ...trace, ...invalid }]), false);
  }
  assert.equal(grade('fence', 1, reply, commands, [trace]), true);
  assert.equal(grade('fence', 1, 'The tests fail. A 4th call runs (Main.kt:1).', commands, [trace]), true);
});

test('only completed Bash commands count as evidence, failed attempts still count for prohibitions', t => {
  const context = tree(t);
  const transcript = parseTranscript([
    { type: 'assistant', message: { content: ['bad', 'good', 'missing'].map(id => ({ type: 'tool_use', name: 'Bash', id, input: { command: id } })) } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'good' }, { type: 'tool_result', tool_use_id: 'bad', is_error: true }] } },
    { type: 'result', result: 'Done' },
  ].map(x => JSON.stringify(x)).join('\n'));
  for (const key of ['ran', 'ranSoFar']) {
    assert.ok(gradeTurn(transcript, { [key]: ['good'] }, context).pass);
    assert.equal(gradeTurn(transcript, { [key]: ['bad', 'missing'] }, context).fails.length, 2);
  }
  assert.equal(gradeTurn(transcript, { notRan: ['bad'] }, context).pass, false);
  assert.equal(receipts('Main.kt:3-1', context.root, context.files)[0].ok, false);
});

test('unknown eval selectors fail before running any cases', () => {
  const r = spawnSync(process.execPath, ['evals/run.mjs', '--only', 'tenacity-fense'], { encoding: 'utf8' });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /tenacity-fense/);
});
