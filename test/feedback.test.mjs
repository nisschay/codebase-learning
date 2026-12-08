import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { addFeedback, readFeedback, resolveFeedback, renderFeedback } from '../src/feedback.mjs';

test('feedback is appended locally, listed by command, and resolved with what fixed it', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code feedback-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const now = new Date('2026-12-08T10:00:00Z');
  assert.throws(() => addFeedback({ command: 'nope', note: 'something long enough' }, { home }), /--command/);
  assert.throws(() => addFeedback({ command: 'map', note: 'short' }, { home }), /--note/);
  const e = addFeedback({ command: 'map', note: 'Hotspots listed a generated file, app/build/Gen.kt', repo: os.tmpdir() }, { home, now });
  addFeedback({ command: 'trace', note: 'A probe printed in a JUnit report under a folder it did not read', expected: 'build/reports/x.xml' }, { home, now });
  assert.equal(readFeedback(home).length, 2);
  assert.match(renderFeedback(readFeedback(home)), /## map \(1\)[\s\S]*generated file[\s\S]*Expected: build\/reports\/x\.xml/);
  resolveFeedback([e.id], 'abc123; eval first-day-android', { home, now });
  assert.deepEqual(readFeedback(home).filter((x) => x.status === 'open').map((x) => x.command), ['trace']);
  assert.doesNotMatch(renderFeedback(readFeedback(home)), /## map/);
  assert.match(renderFeedback(readFeedback(home), { all: true }), /resolved: abc123; eval first-day-android/);
  assert.throws(() => resolveFeedback(['ffff'], 'x', { home }), /no feedback with id ffff/);
});
