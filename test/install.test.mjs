import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { install, upsertBlock, removeBlock, importsAgents } from '../src/install.mjs';

test('upsertBlock appends once and replaces in place', () => {
  const once = upsertBlock('# Rules\n\nBe kind.\n', 'first');
  assert.match(once, /^# Rules\n\nBe kind\.\n\n<!-- learn-code:start[^\n]*-->\nfirst\n<!-- learn-code:end -->\n$/);
  const twice = upsertBlock(once + '\nAfter.\n', 'second');
  assert.equal((twice.match(/learn-code:start/g) || []).length, 1);
  assert.match(twice, /second/);
  assert.doesNotMatch(twice, /first/);
  assert.match(twice, /After\.\n$/);
});

test('install --repo copies the skills, writes AGENTS.md, and makes CLAUDE.md import it', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  install(['--repo', repo], { log: () => {} });
  for (const d of ['.agents/skills', '.claude/skills']) {
    assert.ok(fs.existsSync(path.join(repo, d, 'learn-code', 'SKILL.md')));
    assert.ok(fs.existsSync(path.join(repo, d, 'learn-code', 'modes', 'first-day.md')));
    assert.ok(!fs.existsSync(path.join(repo, d, 'codebase-tutor')), 'the tutor is the CLI\'s system prompt, not a standalone skill');
  }
  assert.match(fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8'), /learn-code\/SKILL\.md/);
  assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), '@AGENTS.md\n');
  const shared = fs.readFileSync(path.join(repo, '.learn-code', 'README.md'), 'utf8');
  assert.match(shared, /`map\.md`[\s\S]*`why\/\*\.md`[\s\S]*`bank\/\*\.json`/, 'the README says what is shared');
  assert.match(shared, /\*\*Personal, never here:\*\*.*~\/\.learn-code\/progress\//);
  const snap = () => ['AGENTS.md', 'CLAUDE.md', '.agents/skills/learn-code/SKILL.md', '.claude/skills/learn-code/SKILL.md', '.learn-code/README.md'].map((f) => fs.readFileSync(path.join(repo, f), 'utf8'));
  const before = snap();
  install(['--repo', repo], { log: () => {} });
  assert.deepEqual(snap(), before, 'a second install changes nothing');
});

test('install --repo keeps a .learn-code/README.md the team wrote themselves', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repo, '.learn-code'));
  fs.writeFileSync(path.join(repo, '.learn-code', 'README.md'), '# Ours\n');
  const lines = [];
  install(['--repo', repo], { log: (l) => lines.push(l) });
  assert.equal(fs.readFileSync(path.join(repo, '.learn-code', 'README.md'), 'utf8'), '# Ours\n');
  assert.ok(lines.some((l) => /has your own edits; left as it is/.test(l)));
});

test('install --repo adds the block to an existing CLAUDE.md that does not import AGENTS.md', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), '# Team rules\n');
  install(['--repo', repo], { log: () => {} });
  const claude = fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8');
  assert.match(claude, /^# Team rules\n\n<!-- learn-code:start/);
});

test('install writes skills once when .agents/skills links to .claude/skills', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repo, '.claude', 'skills', 'other'), { recursive: true });
  fs.mkdirSync(path.join(repo, '.agents'));
  fs.symlinkSync('../.claude/skills', path.join(repo, '.agents', 'skills'));
  const lines = [];
  install(['--repo', repo], { log: (s) => lines.push(s) });
  assert.ok(fs.lstatSync(path.join(repo, '.agents', 'skills')).isSymbolicLink(), 'the link is kept');
  assert.ok(fs.existsSync(path.join(repo, '.claude', 'skills', 'other')), 'other skills are kept');
  assert.ok(fs.existsSync(path.join(repo, '.claude', 'skills', 'learn-code', 'SKILL.md')));
  assert.ok(lines.some((l) => l.includes('same folder')));
});

test('every mode file the skill links to exists', () => {
  const root = path.resolve(import.meta.dirname, '..', 'skills', 'learn-code');
  const links = [...fs.readFileSync(path.join(root, 'SKILL.md'), 'utf8').matchAll(/\]\((modes\/[^)]+)\)/g)].map((m) => m[1]);
  assert.ok(links.length >= 6);
  for (const l of links) assert.ok(fs.existsSync(path.join(root, l)), l);
});

test('every learn-code command the skill names exists and has --help', () => {
  const root = path.resolve(import.meta.dirname, '..', 'skills', 'learn-code');
  const text = ['SKILL.md', ...fs.readdirSync(path.join(root, 'modes')).map((f) => path.join('modes', f))].map((f) => fs.readFileSync(path.join(root, f), 'utf8')).join('\n');
  const named = new Set([...text.matchAll(/`learn-code ([a-z]+)\b/g)].map((m) => m[1]));
  for (const c of ['map', 'why', 'trace', 'bank', 'progress', 'feedback']) assert.ok(named.has(c), `the skill names learn-code ${c}`);
  named.delete('doctor'); // checks the machine, not an evidence command
  for (const c of named) {
    const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '..', 'bin', 'learn-code.mjs'), c, '--help'], { encoding: 'utf8' });
    assert.equal(r.status, 0, `learn-code ${c} --help: ${r.stderr}`);
    assert.match(r.stdout, new RegExp(`usage: learn-code ${c}\\b`), c);
  }
});

test('upsertBlock refuses a broken or doubled block instead of guessing', () => {
  const block = upsertBlock('', 'x');
  assert.throws(() => upsertBlock(block.replace('<!-- learn-code:end -->', '') + '\n# Team section\n', 'y'), /without its end marker/);
  assert.throws(() => upsertBlock(block + block, 'y'), /more than one/);
  assert.match(upsertBlock('Mentions <!-- learn-code:end --> in prose.\n', 'y'), /prose\.\n\n<!-- learn-code:start/);
});

test('install refuses to replace a skill folder it did not install, unless forced', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  const mine = path.join(repo, '.claude', 'skills', 'learn-code');
  fs.mkdirSync(mine, { recursive: true });
  fs.writeFileSync(path.join(mine, 'run.sh'), 'echo mine\n');
  assert.throws(() => install(['--repo', repo], { log: () => {} }), /not installed by learn-code/);
  assert.ok(fs.existsSync(path.join(mine, 'run.sh')));
  install(['--repo', repo, '--force'], { log: () => {} });
  assert.ok(!fs.existsSync(path.join(mine, 'run.sh')) && fs.existsSync(path.join(mine, 'SKILL.md')));
});

test('install keeps a per-skill link and writes its target once', (t) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.mkdirSync(path.join(repo, '.claude', 'skills'), { recursive: true });
  install(['--repo', repo], { log: () => {} });
  fs.rmSync(path.join(repo, '.claude', 'skills', 'learn-code'), { recursive: true });
  fs.symlinkSync('../../.agents/skills/learn-code', path.join(repo, '.claude', 'skills', 'learn-code'));
  install(['--repo', repo], { log: () => {} });
  assert.ok(fs.lstatSync(path.join(repo, '.claude', 'skills', 'learn-code')).isSymbolicLink());
});

test('a CLAUDE.md that imports AGENTS.md gets no second copy, and loses an old one', (t) => {
  for (const line of ['@AGENTS.md', '@./AGENTS.md', '- @AGENTS.md', 'See @AGENTS.md for the rules']) assert.ok(importsAgents('# Rules\n' + line + '\n'), line);
  assert.ok(!importsAgents('Read AGENTS.md and mail me@AGENTS.md\n'));
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-install-'));
  t.after(() => fs.rmSync(repo, { recursive: true, force: true }));
  fs.writeFileSync(path.join(repo, 'CLAUDE.md'), upsertBlock('# Rules\n\nSee @AGENTS.md\n', 'old'));
  install(['--repo', repo], { log: () => {} });
  assert.equal(fs.readFileSync(path.join(repo, 'CLAUDE.md'), 'utf8'), '# Rules\n\nSee @AGENTS.md\n');
  assert.equal(removeBlock('no block\n'), 'no block\n');
});

test('install --global writes to the given home, and to Codex only when it is set up', (t) => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-home-'));
  t.after(() => fs.rmSync(home, { recursive: true, force: true }));
  install(['--global'], { log: () => {}, home });
  assert.ok(fs.existsSync(path.join(home, '.claude', 'skills', 'learn-code', 'SKILL.md')));
  assert.ok(fs.existsSync(path.join(home, '.agents', 'skills', 'learn-code', 'SKILL.md')));
  assert.match(fs.readFileSync(path.join(home, '.claude', 'CLAUDE.md'), 'utf8'), /~\/\.agents\/skills\/learn-code\/SKILL\.md/);
  assert.ok(!fs.existsSync(path.join(home, '.codex')));
  fs.mkdirSync(path.join(home, '.codex'));
  install(['--global'], { log: () => {}, home });
  assert.ok(fs.existsSync(path.join(home, '.codex', 'AGENTS.md')));
});
