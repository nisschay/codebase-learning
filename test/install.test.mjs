import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { install } from '../packages/core/src/install.mjs';

test('install --repo copies the skills, writes AGENTS.md, and makes CLAUDE.md import it', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  install(['--repo', repo], { log: () => {} });
  for (const d of ['.agents/skills', '.claude/skills']) {
    assert.ok(fs.existsSync(path.join(repo, d, 'learn-code', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(repo, d, 'learn-code', 'modes', 'first-day.md')));
  }
  assert.match(fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8'), /learn-code\/SKILL\.md/);
  assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
  const shared = fs.readFileSync(path.join(repo, '.learn-code', 'README.md'), 'utf8');
  assert.match(shared, /`map\.md`[\s\S]*`areas\.json`[\s\S]*`why\/\*\.md`/, 'the README says what is shared');
  assert.match(shared, /\*\*Personal, never here:\*\*.*~\/\.learn-code\/progress\//);
  const snap = () => ['AGENTS.md', 'CLAUDE.md', '.agents/skills/learn-code/SKILL.md', '.claude/skills/learn-code/SKILL.md', '.learn-code/README.md'].map((f) => fs.readFileSync(path.join(repo, f), 'utf8'));
  const before = snap();
  install(['--repo', repo], { log: () => {} });
  assert.deepEqual(snap(), before, 'a second install changes nothing');
});

test('every learn-code command the skill names exists and has --help', () => {
  const root = path.resolve(import.meta.dirname, '..', 'packages', 'core', 'skills', 'learn-code');
  const text = ['SKILL.md', ...fs.readdirSync(path.join(root, 'modes')).map((f) => path.join('modes', f))].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const named = new Set([...text.matchAll(/`learn-code ([a-z]+)\b/g)].map((m) => m[1]));
  for (const c of ['map', 'why', 'trace', 'who', 'areas', 'drill', 'progress', 'feedback']) assert.ok(named.has(c), `the skill names learn-code ${c}`);
  named.delete('doctor'); // checks the machine, not an evidence command
  for (const c of named) {
    const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '..', 'packages', 'core', 'bin', 'learn-code.mjs'), c, '--help'], { encoding: 'utf8' });
    assert.equal(r.status, 0, `learn-code ${c} --help: ${r.stderr}`);
    assert.match(r.stdout, new RegExp(`usage: learn-code ${c}\\b`), c);
  }
});


test('install --force replaces a symlink without deleting its target', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'install link-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const dest = path.join(home, '.claude/skills/learn-code');
  const source = path.join(home, 'my source');
  fs.mkdirSync(source);
  fs.writeFileSync(path.join(source, 'uncommitted'), 'keep');
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.symlinkSync(source, dest);
  install(['--global', '--force'], { home, log() {} });
  assert.ok(fs.existsSync(path.join(source, 'uncommitted')));
  assert.ok(!fs.lstatSync(dest).isSymbolicLink());
  assert.ok(fs.existsSync(path.join(dest, 'SKILL.md')));
});

test('doctor identifies an outdated managed skill and reinstall refreshes it', t => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'install version-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  const opts = { home, log() {} };
  const doctor = () => spawnSync(process.execPath, [path.resolve('packages/core/bin/learn-code.mjs'), 'doctor'],
    { cwd: home, env: { ...process.env, HOME: home }, encoding: 'utf8' }).stdout;
  install([], opts);
  fs.writeFileSync(path.join(home, '.agents/skills/learn-code/.learn-code-managed'), 'old');
  assert.match(doctor(), /Refresh the skill/);
  install([], opts);
  assert.doesNotMatch(doctor(), /Refresh the skill/);
});
