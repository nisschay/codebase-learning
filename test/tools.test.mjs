// The learner-facing tools where a slip would mislead: a drill must plant the candidate the tests catch, and the
// areas and reading-page checks must hold the agent's paths and line ranges to the commit.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fixtureRepo, cli, worktrees } from './evidence-helpers.mjs';
import { openRepo } from '../packages/core/src/evidence/repo.mjs';
import { checkAreas } from '../packages/core/src/evidence/areas.mjs';
import { checkLesson } from '../packages/media/src/read.mjs';

const ADD = 'a=$1\nb=$2\necho $((a + b))\n';
const TEST = 'out=$(sh add.sh 2 3)\nif [ "$out" = 5 ]; then echo "ok add"; else echo "FAIL add: expected 5, got $out"; exit 1; fi\n';

test('drill plants the candidate the tests catch, judges guesses, and sees the fix', () => {
  const r = fixtureRepo([{ files: { 'add.sh': ADD, 'test.sh': TEST } }]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-home-'));
  try {
    // The first candidate changes nothing the test sees, so whichever order they are tried in, the second is planted.
    const plant = cli(['drill', 'plant', 'sh test.sh', '--bug', 'add.sh:2=b=$2  # same', '--bug', 'add.sh:3=echo $((a - b))', '--level', 'easy'], { cwd: r.dir, home });
    assert.equal(plant.code, 0, plant.err);
    assert.doesNotMatch(plant.out, /a - b/, 'the planted change is not shown');
    const id = plant.out.match(/\bd\d+\b/)[0];
    const meta = JSON.parse(fs.readFileSync(fs.readdirSync(path.join(home, '.learn-code', 'drills'), { recursive: true }).map((f) => path.join(home, '.learn-code', 'drills', f)).find((f) => f.endsWith(`${id}.json`)), 'utf8'));
    assert.match(fs.readFileSync(path.join(meta.copy, 'add.sh'), 'utf8'), /a - b/);

    assert.doesNotMatch(cli(['drill', 'guess', id, '--at', 'test.sh:1'], { cwd: r.dir, home }).out, /\*\*Yes/);
    assert.match(cli(['drill', 'guess', id, '--at', 'add.sh:3'], { cwd: r.dir, home }).out, /\*\*Yes: add\.sh:3/);
    assert.match(cli(['drill', 'check', id], { cwd: r.dir, home }).out, /\*\*Not fixed yet/);
    fs.writeFileSync(path.join(meta.copy, 'add.sh'), ADD);
    assert.match(cli(['drill', 'check', id], { cwd: r.dir, home }).out, /\*\*Selected checks passed:/);
    assert.match(cli(['drill', 'reveal', id, '--hints', '2'], { cwd: r.dir, home }).out, /a - b/);
    const revisit = cli(['progress', 'revisit'], { cwd: r.dir, home });
    assert.match(revisit.out, /answer shown.*2 hints/);
    assert.doesNotMatch(revisit.out, /add.sh:3|a - b/);
    assert.equal(worktrees(r.dir), 1);
  } finally {
    r.cleanup();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('areas and reading lessons are checked against the commit', () => {
  const r = fixtureRepo([{ files: { 'src/a.py': 'def f(x):\n\n    return x + 1\n', 'src/b.py': 'B = 2\n', 'README.md': 'hi\n' } }]);
  try {
    const repo = openRepo(r.dir);
    const area = (id, paths) => ({ id, name: id, does: 'Does a thing.', paths });
    const errs = checkAreas(repo, { summary: 'A tiny repo.', areas: [area('a', ['src/a.py']), area('b', ['src/']), area('c', ['README.md']), area('d', ['nope/'])], links: [{ from: 'a', to: 'zz', label: 'calls' }] });
    assert.ok(errs.some((e) => e.includes('nope/')), errs.join('\n'));
    assert.ok(errs.some((e) => e.includes('zz')), errs.join('\n'));
    assert.equal(errs.length, 2, errs.join('\n'));

    const lesson = (notes, extra = {}) => ({ title: 'T', why: 'W', summary: ['S'], next: [], glossary: [], ...extra,
      sections: [{ id: 'f', title: 'f', why: 'w', file: 'src/a.py', start: 1, end: 3, notes, check: { q: 'q', options: [{ text: 'a', right: true, why: 'y' }, { text: 'b', right: false, why: 'n' }, { text: 'c', right: false, why: 'n' }] } }] });
    assert.deepEqual(checkLesson(lesson([{ start: 1, end: 1, text: 'Define f.' }, { start: 3, end: 3, text: 'Add one.' }]), repo), []);
    assert.match(checkLesson(lesson([{ start: 1, end: 1, text: 'Define f.' }]), repo).join('\n'), /line 3 of src\/a\.py has no note/);
    assert.match(checkLesson(lesson([{ start: 1, end: 9, text: 'All.' }]), repo).join('\n'), /outside the section/);
    assert.match(checkLesson(lesson([{ start: 1, end: 3, text: 'All.' }], { glossary: [{ term: 'monad', plain: 'p' }] }), repo).join('\n'), /"monad" is not used/);
    const past = lesson([{ start: 1, end: 4, text: 'All.' }]);
    past.sections[0].end = 4;
    assert.match(checkLesson(past, repo).join('\n'), /lines 1-4 are not in src\/a\.py, which has 3 lines/, 'the newline at the end of a file does not start a fourth line');
  } finally {
    r.cleanup();
  }
});

test('areas rate records what the learner knows and starts next to it', () => {
  const r = fixtureRepo([{ files: { 'api/a.py': 'A = 1\n', 'db/b.py': 'B = 2\n', 'jobs/c.py': 'C = 3\n', 'ui/d.py': 'D = 4\n' } }]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-home-'));
  try {
    const area = (id) => ({ id, name: id.toUpperCase(), does: 'Does a thing.', paths: [`${id}/`] });
    const areas = { summary: 'A tiny app.', areas: ['api', 'db', 'jobs', 'ui'].map(area),
      links: [{ from: 'ui', to: 'api', label: 'calls' }, { from: 'api', to: 'db', label: 'reads from' }, { from: 'jobs', to: 'db', label: 'writes to' }] };
    const set = cli(['areas', 'set', '-'], { cwd: r.dir, home, input: JSON.stringify(areas) });
    assert.equal(set.code, 0, set.err);
    assert.match(cli(['areas'], { cwd: r.dir, home }).out, /Not rated by/);
    assert.match(cli(['areas', 'rate', '--know', 'ui', '--fuzzy', 'nope'], { cwd: r.dir, home }).err, /no area nope/);
    assert.match(cli(['areas', 'rate', '--know', 'ui', '--fuzzy', 'ui'], { cwd: r.dir, home }).err, /both known and fuzzy/);
    const rated = cli(['areas', 'rate', '--know', 'ui', '--fuzzy', 'api'], { cwd: r.dir, home });
    assert.equal(rated.code, 0, rated.err);
    assert.match(rated.out, /Start here, in order:\n1\. API \(fuzzy, next to UI, which you know\)/);
    assert.match(cli(['progress'], { cwd: r.dir, home }).out, /knows UI; fuzzy on API; new to DB, JOBS\./);
    r.commit({ files: { 'api/a.py': null, 'jobs/c.py': 'new' } });
    const focus = cli(['areas', '--focus', 'api'], { cwd: r.dir, home });
    assert.equal(focus.code, 0, focus.err);
    assert.match(focus.out, /UI calls API/);
    assert.match(focus.out, /API reads from DB/);
    assert.match(focus.out, /Recheck.*API/);
    assert.doesNotMatch(focus.out, /JOBS/);
    assert.equal(cli(['areas', '--focus', 'gone'], { cwd: r.dir, home }).code, 2);
    assert.equal(worktrees(r.dir), 1);
  } finally {
    r.cleanup();
    fs.rmSync(home, { recursive: true, force: true });
  }
});

test('feedback takes every learn-code command, and progress a whole-number confidence', () => {
  const r = fixtureRepo([{ files: { 'a.sh': 'echo a\n' } }]);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'lc-home-'));
  try {
    for (const c of ['who', 'areas', 'drill', 'trace', 'skill']) {
      const res = cli(['feedback', 'add', '--command', c, '--note', 'a.sh:1: printed x, is y'], { cwd: r.dir, home });
      assert.equal(res.code, 0, `${c}: ${res.err}`);
    }
    assert.match(cli(['feedback', 'add', '--command', 'bank', '--note', 'n'], { cwd: r.dir, home }).err, /--command must be one of/);
    const check = cli(['progress', 'add', '--part', 'p', '--confidence', '4', '--score', '1/2'], { cwd: r.dir, home });
    assert.match(check.out, /4\/5.*1\/2/);
    assert.doesNotMatch(cli(['progress'], { cwd: r.dir, home }).out, /confidence 75%/);
    assert.match(cli(['progress', 'add', '--part', 'p', '--confidence', '3.5', '--score', '1/2'], { cwd: r.dir, home }).err, /whole number from 1 to 5/);
  } finally {
    r.cleanup();
    fs.rmSync(home, { recursive: true, force: true });
  }
});
