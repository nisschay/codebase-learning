import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const read = file => JSON.parse(fs.readFileSync(path.join(root, file), 'utf8'));

test('only reviewed public sources are used in the shipped lessons, practice and agent evaluations', () => {
  const sources = new Map([['tenacity', 'jd/tenacity'], ['t3code', 'pingdotgg/t3code']]);
  const reviewed = new Set(sources.values());
  for (const c of read('evals/cases.json').cases) assert.ok(reviewed.has(c.repo), 'Review the new evaluation source before publishing.');
  const library = 'packages/core/library';
  for (const file of fs.readdirSync(path.join(root, library)).filter(name => name.endsWith('.json'))) {
    const data = read(path.join(library, file));
    if (file === 'practice.json') {
      for (const item of data) assert.ok(reviewed.has(item.repository), 'Review the new exercise source before publishing.');
    } else {
      for (const repo of data.repositories) {
        assert.ok(sources.has(repo.name), 'Review the new lesson source before publishing.');
        assert.deepEqual(Object.keys(repo).sort(), ['commit', 'name'], 'Remove local settings from shared repository bindings.');
      }
    }
  }
});

test('local learner records and credentials stay out of the public checkout', () => {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean);
  const personal = ['.env', '.env.local', '.learn-code/progress/user.json', '.learn-code/drills/d1.json',
    '.learn-code/feedback.jsonl', '.learn-code/walkthroughs/lesson.json', '.learn-code/runs/example/video.mp4'];
  const ignored = execFileSync('git', ['check-ignore', '--no-index', '-z', '--stdin'], {
    cwd: root, encoding: 'utf8', input: personal.join('\0') + '\0',
  });
  assert.deepEqual(ignored.split('\0').filter(Boolean), personal);
  const tracked = git('ls-files', '-z');
  assert.ok(!tracked.some(f => /(^|\/)(?:\.env(?:\..+)?$|\.learn-code\/(?:feedback\.jsonl|progress\/|drills\/|walkthroughs\/|runs\/|evals\/|cache\/))/.test(f)),
    'Remove personal data and environment files from the branch before pushing.');
});
