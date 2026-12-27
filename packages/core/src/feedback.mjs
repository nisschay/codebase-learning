// `learn-code feedback`: where an agent (or a person) writes down that an evidence command got something wrong or left
// something out, so the miss reaches whoever improves learn-code instead of being worked around and forgotten.
//   add      append one entry to ~/.learn-code/feedback.jsonl, with the repo, its commit and the command that missed
//   list     the open entries (--all for resolved ones too), newest last
//   resolve  mark entries fixed, with what fixed them (a commit, an eval case)
// The file is personal and local; nothing is sent anywhere. The maintainer loop in AGENTS.md turns entries into eval
// cases (evals/cases.json) and fixes.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { HOME } from './paths.mjs';
import { UsageError } from './errors.mjs';
import { run } from './evidence/repo.mjs';
import { COMMANDS as ALL } from './commands.mjs';

const FEEDBACK_USAGE = `usage: learn-code feedback add --command <name> --note "<what was wrong or missing>" [--expected "<what it should have said>"] [--repo .] [--args "<the arguments you ran it with>"]
       learn-code feedback list [--all] [--json]
       learn-code feedback resolve <id>... --fixed "<commit, eval case or reason>"
  Records where a command (any learn-code command, or "skill" for the skill itself) was wrong or left
  something out, in ${path.join(HOME, 'feedback.jsonl')}. Nothing leaves this machine.
  Write the note as a fact a maintainer can check: the file and line, what the command printed, what is true instead.`;

const COMMANDS = new Set([...Object.keys(ALL), 'skill', 'other']);
const feedbackFile = (home = HOME) => path.join(home, 'feedback.jsonl');

function readFeedback(home = HOME) {
  const file = feedbackFile(home);
  if (!fs.existsSync(file)) return [];
  const byId = new Map();
  // Append-only: a later line with the same id (a resolution) updates the earlier one.
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e?.id) byId.set(e.id, { ...byId.get(e.id), ...e });
  }
  return [...byId.values()];
}

const append = (home, e) => { fs.mkdirSync(home, { recursive: true }); fs.appendFileSync(feedbackFile(home), JSON.stringify(e) + '\n'); };

// Omit local paths and credentials. Review free text and project names before sharing.
function repoInfo(dir) {
  const git = (...a) => run('git', ['-C', dir, ...a]);
  const top = git('rev-parse', '--show-toplevel');
  if (top.code !== 0) return { repo: path.basename(path.resolve(dir)) };
  const root = top.out.trim();
  const remote = git('remote', 'get-url', 'origin').out.trim().replace(/^https?:\/\/[^@/]*@/, 'https://');
  return { repo: path.basename(root), remote: /^(?:https?:\/\/|git@)/.test(remote) ? remote.split(/[?#]/)[0] : null, commit: git('rev-parse', 'HEAD').out.trim() || null, branch: git('rev-parse', '--abbrev-ref', 'HEAD').out.trim() || null };
}

function addFeedback({ command, note, expected, args, repo = '.' }, { home = HOME, now = new Date() } = {}) {
  if (!command || !COMMANDS.has(command)) throw new UsageError(`--command must be one of ${[...COMMANDS].join(', ')}`);
  if (!note || note.trim().length < 10) throw new UsageError('--note must say what was wrong or missing (at least a sentence)');
  const e = { id: crypto.randomBytes(4).toString('hex'), at: now.toISOString(), command, args: args || null, note: note.trim(), expected: expected?.trim() || null, ...repoInfo(repo), status: 'open' };
  append(home, e);
  return e;
}

function resolveFeedback(ids, fixed, { home = HOME, now = new Date() } = {}) {
  if (!ids.length) throw new UsageError('resolve needs at least one id');
  if (!fixed?.trim()) throw new UsageError('resolve needs --fixed "<commit, eval case or reason>"');
  const known = new Map(readFeedback(home).map((e) => [e.id, e]));
  const missing = ids.filter((id) => !known.has(id));
  if (missing.length) throw new UsageError(`no feedback with id ${missing.join(', ')}`);
  for (const id of ids) append(home, { id, status: 'resolved', resolved: now.toISOString(), fixed: fixed.trim() });
  return ids.map((id) => ({ ...known.get(id), status: 'resolved', fixed: fixed.trim() }));
}

function renderFeedback(entries, { all = false } = {}) {
  const shown = entries.filter((e) => all || e.status !== 'resolved');
  if (!shown.length) return all ? 'No feedback recorded yet.\n' : 'No open feedback. (`learn-code feedback list --all` shows resolved entries.)\n';
  const out = [`# learn-code feedback (${shown.length}${all ? '' : ' open'})`, ''];
  const byCommand = new Map();
  for (const e of shown) (byCommand.get(e.command) || byCommand.set(e.command, []).get(e.command)).push(e);
  for (const [command, es] of [...byCommand].sort((a, b) => b[1].length - a[1].length)) {
    out.push(`## ${command} (${es.length})`, '');
    for (const e of es) {
      out.push(`- **${e.id}** ${String(e.at).slice(0, 10)} ${e.remote || e.repo}${e.commit ? '@' + e.commit.slice(0, 8) : ''}${e.args ? `, ran \`learn-code ${command} ${e.args}\`` : ''}${e.status === 'resolved' ? ` (resolved: ${e.fixed})` : ''}`);
      out.push(`  ${e.note}`);
      if (e.expected) out.push(`  Expected: ${e.expected}`);
    }
    out.push('');
  }
  return out.join('\n');
}

export async function feedbackCommand(argv) {
  const [sub, ...rest] = argv;
  if (!sub || sub === '--help' || sub === '-h') return console.log(FEEDBACK_USAGE);
  let o;
  try {
    o = parseArgs({ args: rest, strict: true, allowPositionals: true, options: {
      command: { type: 'string' }, note: { type: 'string' }, expected: { type: 'string' }, args: { type: 'string' }, repo: { type: 'string' },
      all: { type: 'boolean' }, json: { type: 'boolean' }, fixed: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  if (o.values.help) return console.log(FEEDBACK_USAGE);
  const v = o.values;
  if (sub === 'add') {
    if (o.positionals.length) throw new UsageError('add takes its text through --note');
    const e = addFeedback(v);
    console.log(`recorded ${e.id} in ${feedbackFile()} (${e.command}${e.commit ? ` at ${e.commit.slice(0, 10)}` : ''}). Thank you: whoever improves learn-code reads this file.`);
  } else if (sub === 'list') {
    const entries = readFeedback();
    if (v.json) console.log(JSON.stringify(entries.filter((e) => v.all || e.status !== 'resolved'), null, 2));
    else process.stdout.write(renderFeedback(entries, { all: v.all }));
  } else if (sub === 'resolve') {
    const done = resolveFeedback(o.positionals, v.fixed);
    console.log(`resolved ${done.map((e) => e.id).join(', ')}`);
  } else throw new UsageError(`unknown feedback command: ${sub} (add, list or resolve)`);
}
