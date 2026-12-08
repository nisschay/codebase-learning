import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { receipts } from '../evals/grade.mjs';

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

