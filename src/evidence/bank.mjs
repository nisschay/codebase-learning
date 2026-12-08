// `learn-code bank`: a question bank the team shares in <repo>/.learn-code/bank/, one JSON file per question.
// Each question is verified when it is added: it is pinned to lines (file, range and a hash of their content) at a
// commit, and it carries a command that checks the answer, which must pass. `bank check` flags or retires questions
// whose lines changed since, so the bank never teaches a stale fact. Who answered what, and how well, is personal
// and lives in ~/.learn-code/progress (see progress.mjs for the spacing rule).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { openRepo, repoPath, parseLocation, linesOf, sha256, locate, run } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { withScratch, runBounded } from './scratch.mjs';
import { loadProgress, saveProgress, schedule, today, calibration, calibrationPoints, describeCalibration, INTERVALS } from './progress.mjs';
import { code, numbered, fenceFor, table, short, clipLines, plural } from './md.mjs';

export const BANK_USAGE = `usage: learn-code bank <add|list|show|due|record|check> [--repo .]
  add     --question "<q>" --answer "<a>" --check "<command>" --at <file:start-end>[,<file:start-end>]
          [--topic <t>] [--kind predict|explain|what-breaks|other] [--replace <id>] [--no-run] [--timeout 300]
          Pins the question to those lines at HEAD and runs the check (in a scratch worktree); it must pass.
  list    [--all] [--topic <t>]               the questions (active ones unless --all)
  show    <id>                                 the question, its answer, its check and its lines as they are now
  due     [--learner <name>] [--limit 5] [--new 3]   what this learner should answer now (no answers printed)
  record  <id> --score <0-1> --confidence <1-5> [--learner <name>]   after the learner answered and the check ran
  check   [--ref HEAD] [--write] [--run] [--timeout 300]
          flags questions whose lines changed (and, with --run, whose check now fails); --write records it in the
          bank (moved lines are re-pinned, changed lines mark the question stale, a deleted file retires it).
          Exits 1 when anything is stale or failing, for CI.`;

export const bankDir = (repo) => path.join(repo.root, '.learn-code', 'bank');

export function loadBank(repo) {
  const dir = bankDir(repo);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort().flatMap((f) => {
    try { return [{ ...JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')), _file: path.join(dir, f) }]; } catch { return []; }
  });
}

function saveQuestion(repo, q) {
  const { _file, ...data } = q;
  const file = _file || path.join(bankDir(repo), `${q.id}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  return file;
}

function find(bank, id) {
  const q = bank.find((x) => x.id === id) || (id && bank.filter((x) => x.id.startsWith(id)).length === 1 ? bank.find((x) => x.id.startsWith(id)) : null);
  if (!q) throw new UsageError(`no question ${JSON.stringify(id)} in the bank (learn-code bank list --all shows them)`);
  return q;
}

const span = (a) => `${a.file}:${a.start}${a.end > a.start ? `-${a.end}` : ''}`;
const slugOf = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').split('-').slice(0, 6).join('-');

// Where each anchor is at `repo` (a commit): same, moved, changed or gone.
export function anchorsNow(repo, q) {
  return q.anchors.map((a) => ({ ...a, now: locate(repo.read(a.file), a) }));
}

// ok | moved | stale | retired, from the anchors.
export function freshness(anchors) {
  if (anchors.every((a) => a.now.status === 'gone')) return 'retired';
  if (anchors.some((a) => a.now.status === 'changed' || a.now.status === 'gone')) return 'stale';
  return anchors.some((a) => a.now.status === 'moved') ? 'moved' : 'ok';
}

async function runCheck(repo, command, timeoutSec) {
  return withScratch(repo, (wt) => runBounded(command, { cwd: wt, timeoutSec, root: repo.root }));
}

async function add(repo, o) {
  for (const k of ['question', 'answer', 'check', 'at']) if (!o[k]) throw new UsageError(`bank add needs --${k}`);
  const kinds = ['predict', 'explain', 'what-breaks', 'other'];
  if (o.kind && !kinds.includes(o.kind)) throw new UsageError(`--kind is one of ${kinds.join(', ')}`);
  const anchors = o.at.split(',').map((spec) => {
    const loc = parseLocation(spec.trim());
    const file = repoPath(repo, loc.file);
    const text = repo.read(file);
    const total = text.split('\n').length - (text.endsWith('\n') ? 1 : 0);
    if (loc.end > total) throw new UsageError(`${file} has ${total} lines; asked for ${loc.start}-${loc.end}`);
    // The pin is the committed text; an uncommitted edit to the file would make the question about code nobody has.
    if (run('git', ['-C', repo.root, 'diff', '--quiet', 'HEAD', '--', file]).code !== 0) throw new UsageError(`${file} has uncommitted changes; commit them first so the question is pinned to code everyone has`);
    return { file, start: loc.start, end: loc.end, hash: sha256(linesOf(text, loc.start, loc.end)) };
  });
  const bank = loadBank(repo);
  const old = o.replace ? find(bank, o.replace) : null;
  let verified = null;
  if (!o['no-run']) {
    const r = await runCheck(repo, o.check, o.timeout);
    if (r.timedOut || r.code !== 0) {
      throw new UsageError(`the check failed (${r.timedOut ? 'timed out' : `exit code ${r.code}`}), so the answer is not verified and the question was not added. The end of its output:\n${clipLines(r.output.trim().split('\n').slice(-15).join('\n'), 15)}`);
    }
    verified = { commit: repo.commit, date: today(), seconds: r.seconds };
  }
  const id = old?.id || `${slugOf(o.question)}-${crypto.randomBytes(3).toString('hex')}`;
  const q = { id, question: o.question.trim(), answer: o.answer.trim(), check: o.check, kind: o.kind || 'other', topic: o.topic || '', anchors, commit: repo.commit, written: today(), by: repo.learner(), verified, status: 'active', ...(old ? { _file: old._file, replaces: old.commit } : {}) };
  const file = saveQuestion(repo, q);
  return `${old ? 'replaced' : 'added'} ${id} (${verified ? `check passed in ${verified.seconds}s` : 'check NOT run (--no-run): unverified'})\n${file}\nCommit the file so the team shares it.`;
}

function list(repo, o) {
  const bank = loadBank(repo).filter((q) => (o.all || q.status === 'active') && (!o.topic || q.topic === o.topic));
  if (!bank.length) return `No ${o.all ? '' : 'active '}questions in ${bankDir(repo)}${o.topic ? ` on ${o.topic}` : ''}. Add one with \`learn-code bank add\`.`;
  return [`# Question bank (${plural(bank.length, 'question')})`, '', table(['id', 'status', 'topic', 'kind', 'question', 'lines', 'verified'],
    bank.map((q) => [q.id, q.status, q.topic, q.kind, short(q.question, 80), q.anchors.map(span).join(', '), q.verified ? q.verified.date : 'no']))].join('\n');
}

function show(repo, id) {
  const q = find(loadBank(repo), id);
  const anchors = anchorsNow(repo, q);
  const state = freshness(anchors);
  const out = [`# ${q.id}`, '', `**Question** (${q.kind}${q.topic ? `, ${q.topic}` : ''}): ${q.question}`, '', `**Answer**: ${q.answer}`, '',
    `**Check**: \`${q.check}\` (run it from the repository root; it passed at ${q.verified ? `${q.verified.commit.slice(0, 10)} on ${q.verified.date}` : 'no commit: never verified'})`, '',
    `Written by ${q.by} on ${q.written} at ${q.commit.slice(0, 10)}. Status: ${q.status}${state !== 'ok' ? `; lines now: ${state}` : ''}.`, ''];
  if (state === 'stale') out.push('**The lines changed since this was written: do not teach this answer until it is re-checked** (`learn-code bank add --replace ' + q.id + ' ...`).', '');
  for (const a of anchors) {
    const text = repo.read(a.file);
    if (a.now.status === 'gone') { out.push(`${a.file}: gone at ${repo.short}.`, ''); continue; }
    const s = a.now.start ?? a.start, e = Math.min(a.now.end ?? a.end, text.split('\n').length);
    out.push(`${a.file}:${s}-${e} (${a.now.status === 'same' ? 'unchanged' : a.now.status === 'moved' ? `unchanged, moved from ${a.start}-${a.end}` : 'CHANGED'})`, '', code(numbered(text, s, e), fenceFor(a.file)), '');
  }
  return out.join('\n');
}

function due(repo, o) {
  const learner = o.learner || repo.learner();
  const p = loadProgress(repo, learner);
  const t = today();
  const limit = Number(o.limit || 5), fresh = Number(o.new ?? 3);
  const active = loadBank(repo).filter((q) => q.status === 'active' && freshness(anchorsNow(repo, q)) !== 'stale');
  const seen = active.filter((q) => p.data.questions[q.id] && p.data.questions[q.id].due <= t)
    .sort((a, b) => +!!p.data.questions[b.id].confidentlyWrong - +!!p.data.questions[a.id].confidentlyWrong || p.data.questions[a.id].due.localeCompare(p.data.questions[b.id].due));
  const unseen = active.filter((q) => !p.data.questions[q.id]).sort((a, b) => a.written.localeCompare(b.written)).slice(0, fresh);
  const pickList = [...seen, ...unseen].slice(0, limit);
  const out = [`# Due for ${learner}: ${plural(pickList.length, 'question')}`, '', describeCalibration(calibration(calibrationPoints(p.data))), ''];
  if (!pickList.length) {
    const next = Object.values(p.data.questions).map((q) => q.due).filter((d) => d > t).sort()[0];
    return out.concat(active.length ? `Nothing due today${next ? `; the next review is on ${next}` : ''}.` : 'The bank has no active questions yet.').join('\n');
  }
  out.push('Ask each one; let the learner answer and rate their confidence (1 to 5) before you look. Then `learn-code bank show <id>` gives the answer and its check: run the check, judge the answer against both, and record it with `learn-code bank record <id> --score <0-1> --confidence <1-5>`.', '');
  for (const q of pickList) {
    const st = p.data.questions[q.id];
    const why = !st ? 'new' : st.confidentlyWrong ? 'answered wrong with high confidence last time' : `box ${st.box}, due ${st.due}`;
    out.push(`- **${q.id}** (${q.kind}; ${why}): ${q.question}\n  Code: ${q.anchors.map(span).join(', ')}`);
  }
  return out.join('\n');
}

function record(repo, id, o) {
  const q = find(loadBank(repo), id);
  const score = Number(o.score), confidence = Number(o.confidence);
  if (!(score >= 0 && score <= 1) || !(Number.isInteger(confidence) && confidence >= 1 && confidence <= 5)) throw new UsageError('record needs --score between 0 and 1 and --confidence 1 to 5');
  const learner = o.learner || repo.learner();
  const p = loadProgress(repo, learner);
  const next = schedule(p.data.questions[q.id], { score, confidence });
  p.data.questions[q.id] = next;
  saveProgress(p);
  return `Recorded ${q.id} for ${learner}: score ${score}, confidence ${confidence}/5. Box ${next.box}, next due ${next.due} (in ${INTERVALS[next.box]} day${INTERVALS[next.box] === 1 ? '' : 's'})${next.confidentlyWrong ? '; confidently wrong, so it comes first next time' : ''}.\n${describeCalibration(calibration(calibrationPoints(p.data)))}`;
}

async function check(repo, o) {
  const bank = loadBank(repo).filter((q) => q.status !== 'retired');
  if (!bank.length) return { text: `No questions to check in ${bankDir(repo)}.`, bad: 0 };
  const rows = [];
  let bad = 0;
  for (const q of bank) {
    const anchors = anchorsNow(repo, q);
    let state = freshness(anchors);
    let note = anchors.filter((a) => a.now.status !== 'same').map((a) => `${a.file}:${a.start}-${a.end} ${a.now.status}${a.now.status === 'moved' ? ` to ${a.now.start}-${a.now.end}` : ''}`).join('; ');
    if (o.run && (state === 'ok' || state === 'moved')) {
      const r = await runCheck(repo, q.check, o.timeout);
      if (r.timedOut || r.code !== 0) { state = 'check fails'; const last = r.output.trim().split('\n').filter((l) => l.trim()).at(-1); note = `\`${q.check}\` ${r.timedOut ? 'timed out' : `exited ${r.code}`}${last ? `: ${short(last, 100)}` : ''}`; }
    }
    if (state === 'stale' || state === 'check fails' || (state === 'retired' && q.status !== 'retired')) bad++;
    rows.push([q.id, q.status, state, note || '']);
    if (o.write) {
      if (state === 'moved') { q.anchors = anchors.map((a) => ({ file: a.file, start: a.now.start, end: a.now.end, hash: a.hash })); saveQuestion(repo, q); }
      else if (state === 'retired' && q.status !== 'retired') { q.status = 'retired'; q.flag = { since: repo.commit, reason: 'every file it is about is gone' }; saveQuestion(repo, q); }
      else if ((state === 'stale' || state === 'check fails') && q.status !== 'stale') { q.status = 'stale'; q.flag = { since: repo.commit, reason: note }; saveQuestion(repo, q); }
      else if (state === 'ok' && q.status === 'stale') { q.status = 'active'; delete q.flag; saveQuestion(repo, q); }
    }
  }
  const text = [`# Bank check at ${repo.short} (\`${repo.ref}\`)`, '', table(['id', 'status', 'now', 'detail'], rows), '',
    bad ? `${plural(bad, 'question')} must not be taught as they are: rewrite them against the current code (\`learn-code bank add --replace <id> ...\`)${o.write ? '' : ', or run with --write to mark them'}.` : 'Every question still matches its code.'].join('\n');
  return { text, bad };
}

export async function bankCommand(argv) {
  const [sub, ...rest] = argv;
  let o;
  try {
    o = parseArgs({ args: rest, strict: true, allowPositionals: true, options: {
      repo: { type: 'string' }, ref: { type: 'string' }, question: { type: 'string' }, answer: { type: 'string' }, check: { type: 'string' }, at: { type: 'string' },
      topic: { type: 'string' }, kind: { type: 'string' }, replace: { type: 'string' }, 'no-run': { type: 'boolean' }, timeout: { type: 'string' },
      all: { type: 'boolean' }, learner: { type: 'string' }, limit: { type: 'string' }, new: { type: 'string' }, score: { type: 'string' }, confidence: { type: 'string' },
      write: { type: 'boolean' }, run: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  const v = { ...o.values, timeout: o.values.timeout ? Number(o.values.timeout) : 300 };
  if (!sub || sub === '--help' || sub === '-h' || v.help) return console.log(BANK_USAGE);
  if (!(v.timeout > 0)) throw new UsageError('--timeout must be a number of seconds');
  const repo = openRepo(v.repo || '.', sub === 'check' ? v.ref || 'HEAD' : 'HEAD');
  const id = o.positionals[0];
  if (['show', 'record'].includes(sub) && !id) throw new UsageError(`bank ${sub} needs a question id`);
  if (sub === 'add') console.log(await add(repo, v));
  else if (sub === 'list') console.log(list(repo, v));
  else if (sub === 'show') console.log(show(repo, id));
  else if (sub === 'due') console.log(due(repo, v));
  else if (sub === 'record') console.log(record(repo, id, v));
  else if (sub === 'check') {
    const { text, bad } = await check(repo, v);
    console.log(text);
    if (bad) process.exitCode = 1;
  } else throw new UsageError(`unknown bank command ${JSON.stringify(sub)}; one of add, list, show, due, record, check`);
}
