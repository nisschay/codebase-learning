import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { tempRepo, storyboard, SERVICE } from './helpers.mjs';

test('packed core works alone; packed media renders using only shipped assets and its core dependency', async (t) => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'learn code packages-'));
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true }));
  const workspace = path.resolve(import.meta.dirname, '..');
  // Install into a new consumer every time. CI also checks an empty registry cache.
  const npm = (args, cwd) => execFileSync('npm', args, {
    cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    timeout: 180_000,
    env: process.env.CI
      ? { ...process.env, npm_config_cache: path.join(tmp, 'npm-cache') }
      : { ...process.env, npm_config_prefer_offline: 'true' },
  });
  const packs = JSON.parse(npm(['pack', '--workspace', 'learn-code', '--workspace', 'learn-code-media', '--pack-destination', tmp, '--json'], workspace));
  const dir = path.join(tmp, 'consumer');
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, 'package.json'), '{"private":true}');
  const archive = (name) => path.join(tmp, packs.find((p) => p.name === name).filename);
  npm(['install', '--no-audit', '--no-fund', archive('learn-code')], dir);
  assert.deepEqual(fs.readdirSync(path.join(dir, 'node_modules')).filter((f) => !f.startsWith('.')), ['learn-code']);
  const core = path.join(dir, 'node_modules/learn-code');
  const media = path.join(dir, 'node_modules/learn-code-media');
  const run = (bin, args) => {
    const r = spawnSync(process.execPath, [bin, ...args], { cwd: dir, encoding: 'utf8', env: { ...process.env, LEARN_CODE_HOME: path.join(tmp, 'home') } });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    return r.stdout;
  };
  const cli = path.join(core, 'bin/learn-code.mjs');
  assert.match(run(cli, ['--help']), /Tools for a teaching agent/);
  assert.match(run(cli, ['practice', 'list']), /missing-pause/);
  assert.match(run(cli, ['practice', 'show', 'missing-pause']), /one-second pause/);
  assert.match(run(cli, ['walkthrough', '--help']), /plan.json/);
  const repo = tempRepo({ 'app/service.py': SERVICE });
  t.after(repo.cleanup);
  run(cli, ['install', '--repo', repo.dir]);
  assert.ok(fs.existsSync(path.join(repo.dir, '.agents/skills/learn-code/modes/videos-and-reading-pages.md')));
  run(cli, ['map', '--repo', repo.dir]);
  assert.equal(spawnSync(process.execPath, [cli, 'render', '--help'], { encoding: 'utf8' }).status, 2);

  npm(['install', '--no-audit', '--no-fund', archive('learn-code-media')], dir);
  const mediaCli = path.join(media, 'bin/learn-code-media.mjs');
  assert.match(run(mediaCli, ['--help']), /usage: learn-code-media/);
  run(mediaCli, ['--repo', repo.dir, '--question', 'How is a message sent?', '--dry-run', '--yes']);
  const lessonPlan = path.join(tmp, 'lesson.json');
  const sharedLesson = path.join(tmp, 'lesson.html');
  fs.writeFileSync(lessonPlan, JSON.stringify({ title: 'A lesson', repositories: [{ name: 'app', path: repo.dir, commit: repo.commits[0] }],
    steps: [{ question: 'What happens?', explanation: 'Check the source.', receipts: [{ repository: 'app', file: 'app/service.py', line: 1 }] }] }));
  const lessonId = /Lesson ([a-f0-9]+)/.exec(run(cli, ['walkthrough', 'start', lessonPlan]))[1];
  run(cli, ['walkthrough', 'export', lessonId, '--out', sharedLesson]);
  assert.match(fs.readFileSync(sharedLesson, 'utf8'), /Check explanation/);
  const portable = path.join(tmp, 'portable.json');
  run(cli, ['walkthrough', 'export', lessonId, '--out', portable]);
  assert.match(run(mediaCli, ['motion', portable, '--lesson-step', '1', '--repo', repo.dir, '--check-only']), /2 scenes pass/);
  assert.equal(spawnSync(process.execPath, [mediaCli, 'motion', portable, '--lesson-step', '2', '--repo', repo.dir, '--check-only']).status, 2);
  const malformed = JSON.parse(fs.readFileSync(portable, 'utf8'));
  malformed.steps[0].receipts[0] = null;
  assert.equal(spawnSync(process.execPath, [mediaCli, 'motion', '--json', JSON.stringify(malformed), '--lesson-step', '1', '--check-only']).status, 2);
  const artifact = JSON.parse(run(cli, ['artifact', '--pr', 'https://github.com/example/project/pull/1', '--file', sharedLesson, '--commit', repo.commits[0]]));
  assert.equal(artifact.status, 'prepared');
  assert.equal(artifact.args[artifact.args.indexOf('--type') + 1], 'embedded_html');
  assert.ok(!fs.readFileSync(sharedLesson, 'utf8').includes(repo.dir));
  const saved = path.join(tmp, 'saved');
  fs.mkdirSync(saved);
  fs.writeFileSync(path.join(saved, 'storyboard.json'), JSON.stringify(storyboard(repo.commits[0])));
  run(mediaCli, ['render', '--run', saved, '--repo', repo.dir, '--check-only']);
  // Motion videos render from the packed page, with KaTeX resolved from the installed dependencies.
  const spec = path.join(tmp, 'motion.json');
  fs.writeFileSync(spec, JSON.stringify({ title: 'Packed', commit: repo.commits[0], scenes: [
    { id: 'hero', kind: 'hero', title: 'Packed' },
    { id: 'math', kind: 'concept', dur: 2, objects: [{ id: 'f', type: 'tex', tex: 'x^2', at: [0, 0] }], actions: [{ do: 'write', target: 'f', at: 0 }] }] }));
  assert.match(run(mediaCli, ['motion', spec, '--repo', repo.dir, '--check-only']), /2 scenes pass every check/);
  assert.match(run(mediaCli, ['motion', '--json', fs.readFileSync(spec, 'utf8'), '--repo', repo.dir, '--check-only']), /2 scenes pass/);
  const { buildPage } = await import(pathToFileURL(path.join(media, 'src/pages.mjs')));
  const page = buildPage('read', { title: 'A lesson', sections: [] });
  assert.match(page, /data:font\/woff2;base64,/);
  assert.doesNotMatch(page, /\/\*@(?:FONTS|BASE|HIGHLIGHT|DATA)@\*\//);
});
