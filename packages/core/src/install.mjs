// `learn-code install`: put the learning skill where agents find it, and point AGENTS.md / CLAUDE.md at it.
//   --repo <path>  .agents/skills/ and .claude/skills/ in that repo, a marked block in its AGENTS.md (and CLAUDE.md),
//                  and .learn-code/README.md explaining the shared folder the evidence commands write to
//   --global       ~/.claude/skills/ and ~/.agents/skills/ for every project on this machine, plus ~/.claude/CLAUDE.md
//                  (and ~/.codex/AGENTS.md when Codex is set up)
// Running it again updates everything in place.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT, expandHome } from './paths.mjs';
import { UsageError } from './errors.mjs';

const SKILLS = ['learn-code'];
const MANAGED = '.learn-code-managed'; // written into each copied skill, so only our own copies are ever replaced
export const skillVersion = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'))).version;
const MARK = '<!-- learn-code:start';
const START = MARK + ' (managed by `learn-code install`; edits inside are replaced) -->';
const END = '<!-- learn-code:end -->';

const count = (text, s) => text.split(s).length - 1;

// Adds the block, or replaces the earlier copy of it, and leaves the rest of the file alone.
function upsertBlock(text, body, file = 'the file') {
  const block = `${START}\n${body.trim()}\n${END}`;
  const starts = count(text, MARK), s = text.indexOf(MARK), e = s < 0 ? -1 : text.indexOf(END, s);
  if (starts === 0) return (text.trimEnd() ? text.trimEnd() + '\n\n' : '') + block + '\n';
  if (starts > 1 || e < 0) throw new UsageError(`${file} has ${starts > 1 ? 'more than one learn-code block' : 'a learn-code start marker without its end marker'}; fix it by hand and run install again`);
  return text.slice(0, s) + block + text.slice(e + END.length);
}

// Removes the block (used when CLAUDE.md already gets it by importing AGENTS.md).
function removeBlock(text) {
  const s = text.indexOf(MARK), e = s < 0 ? -1 : text.indexOf(END, s);
  if (s < 0 || e < 0) return text;
  const before = text.slice(0, s).trimEnd(), after = text.slice(e + END.length).replace(/^\n+/, '');
  return [before, after].filter(Boolean).join('\n\n').replace(/\n*$/, '\n');
}

// Claude Code follows "@path" imports in CLAUDE.md, anywhere in a line.
const importsAgents = (text) => /(^|\s)@(\.\/)?AGENTS\.md\b/m.test(text);

function copySkills(dirs, { force, log }) {
  const written = new Set();
  for (const dir of dirs) {
    if (fs.existsSync(dir) && !fs.statSync(dir).isDirectory()) throw new UsageError(`${dir} is not a folder`);
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) { throw new UsageError(`can't create ${dir} (${e.code}); is it a broken link?`); }
    for (const name of SKILLS) {
      const to = path.join(dir, name);
      // A skills folder, or a skill folder, that links to one already written in this run is left as it is.
      const real = fs.existsSync(to) ? fs.realpathSync(to) : path.join(fs.realpathSync(dir), name);
      if (written.has(real)) { log(`  ${to} is the same folder as one above; skipped`); continue; }
      const source = fs.realpathSync(path.join(ROOT, 'skills', name));
      const entry = fs.lstatSync(to, { throwIfNoEntry: false });
      const target = path.join(fs.realpathSync(dir), name);
      if (source === target || source.startsWith(target + path.sep)) throw new UsageError('Cannot replace the skill source.');
      if (entry && !fs.existsSync(path.join(to, MANAGED)) && !force) {
        throw new UsageError(`${to} already exists and was not installed by learn-code; move it away or pass --force to replace it`);
      }
      fs.rmSync(to, { recursive: true, force: true });
      fs.cpSync(source, to, { recursive: true });
      fs.writeFileSync(path.join(to, MANAGED), skillVersion + '\n');
      written.add(target);
      log(`  ${name} -> ${to}`);
    }
  }
}

function writeBlock(file, body, log) {
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const after = upsertBlock(before, body, file);
  if (after === before) return log(`  ${file} already up to date`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, after);
  log(`  ${before ? 'updated' : 'created'} ${file}`);
}

// <repo>/.learn-code/README.md says what the shared folder holds (map, areas, rationale cards) and that
// progress is personal. Replaced only while it still carries our marker line, so a team's own README is kept.
const FOLDER_MARK = '<!-- learn-code: managed by `learn-code install`';
function writeShared(repo, log) {
  const file = path.join(repo, '.learn-code', 'README.md');
  const text = fs.readFileSync(path.join(ROOT, 'integrations', 'learn-code-folder.md'), 'utf8');
  const before = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  if (before === text) return log(`  ${file} already up to date`);
  if (before !== null && !before.startsWith(FOLDER_MARK)) return log(`  ${file} has your own edits; left as it is`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text);
  log(`  ${before === null ? 'created' : 'updated'} ${file} (what the shared .learn-code/ folder holds)`);
}

const INSTALL_USAGE = `usage: learn-code install --personal | --repo <path> | --global [--force]
  --personal  install the skill for Codex and Claude Code without changing instructions or project files
  --repo <path>  copy the learn-code skill into <path>/.agents/skills and .claude/skills, add a marked block to its
                 AGENTS.md (and CLAUDE.md, unless that imports AGENTS.md), and write .learn-code/README.md
  --global       the same for every project on this machine: ~/.claude/skills, ~/.agents/skills, ~/.claude/CLAUDE.md,
                 and ~/.codex/AGENTS.md when Codex is set up
  --force        replace a skill folder that learn-code did not install
  Running it again updates everything in place.`;

export function install(argv, { log = console.log, home = os.homedir() } = {}) {
  let o;
  try { o = parseArgs({ args: argv, strict: true, options: { personal: { type: 'boolean' }, repo: { type: 'string' }, global: { type: 'boolean' }, force: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values; } catch (e) { throw new UsageError(e.message); }
  if (o.help) return log(INSTALL_USAGE);
  if (o.repo !== undefined && !o.repo.trim()) throw new UsageError('--repo needs a non-empty folder path');
  if (o.repo === undefined && !o.global && !o.personal) o.personal = true;
  if ([o.repo, o.global, o.personal].filter(Boolean).length !== 1) throw new UsageError('choose --personal, --repo <path> or --global');
  if (o.personal) return copySkills([path.join(home, '.agents/skills'), path.join(home, '.claude/skills')], { force: o.force, log });
  const snippet = fs.readFileSync(path.join(ROOT, 'integrations', 'agents-snippet.md'), 'utf8');

  if (o.global) {
    log('installing for every project on this machine');
    copySkills([path.join(home, '.claude', 'skills'), path.join(home, '.agents', 'skills')], { force: o.force, log });
    const global = snippet.replaceAll('`.agents/skills/', '`~/.agents/skills/');
    writeBlock(path.join(home, '.claude', 'CLAUDE.md'), global, log);
    // Codex reads its global instructions from ~/.codex/AGENTS.md.
    if (fs.existsSync(path.join(home, '.codex'))) writeBlock(path.join(home, '.codex', 'AGENTS.md'), global, log);
    return;
  }

  const repo = expandHome(o.repo);
  if (!fs.existsSync(repo) || !fs.statSync(repo).isDirectory()) throw new UsageError(`no such folder: ${o.repo}`);
  log(`installing into ${repo}`);
  copySkills([path.join(repo, '.agents', 'skills'), path.join(repo, '.claude', 'skills')], { force: o.force, log });
  const agents = path.join(repo, 'AGENTS.md'), claude = path.join(repo, 'CLAUDE.md');
  writeBlock(agents, snippet, log);
  // Claude Code reads CLAUDE.md, not AGENTS.md. One that imports AGENTS.md gets the block through it, so it must not
  // carry a second copy; any other CLAUDE.md gets the block itself.
  const text = fs.existsSync(claude) ? fs.readFileSync(claude, 'utf8') : null;
  if (text === null) { fs.writeFileSync(claude, '@AGENTS.md\n'); log(`  created ${claude} (imports AGENTS.md)`); }
  else if (importsAgents(text)) {
    const cleaned = removeBlock(text);
    if (cleaned !== text) { fs.writeFileSync(claude, cleaned); log(`  removed the old block from ${claude}; it imports AGENTS.md`); }
    else log(`  ${claude} imports AGENTS.md; nothing to add`);
  } else writeBlock(claude, snippet, log);
  writeShared(repo, log);
  log('commit the new files so the whole team gets them');
}
