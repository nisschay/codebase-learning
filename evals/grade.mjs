// Deterministic grading of one teaching turn from a `claude -p --output-format stream-json` transcript. No model judges
// another model here: each check is something a transcript either shows or does not (a command that ran, a receipt
// that points at a real line, a question left for the learner, a name the answer must contain).
import fs from 'node:fs';
import path from 'node:path';

// { sessionId, commands, reply, cost, error } from the stream's JSON lines.
export function parseTranscript(text) {
  const pending = new Map();
  const t = { sessionId: null, attempted: [], commands: [], reply: '', cost: 0, error: null };
  for (const line of text.split('\n')) {
    if (!line.trim()) continue;
    let e;
    try { e = JSON.parse(line); } catch { continue; }
    if (e.session_id) t.sessionId = e.session_id;
    if (e.type === 'assistant') {
      for (const c of e.message?.content || []) if (c.type === 'tool_use' && c.name === 'Bash' && c.input?.command) {
        t.attempted.push(c.input.command);
        pending.set(c.id, c.input.command);
      }
    }
    if (e.type === 'user' && Array.isArray(e.message?.content)) {
      for (const c of e.message.content) {
        if (c.type !== 'tool_result' || !pending.has(c.tool_use_id)) continue;
        if (!c.is_error) t.commands.push(pending.get(c.tool_use_id));
        pending.delete(c.tool_use_id);
      }
    }
    if (e.type === 'result') {
      t.reply = e.result || '';
      t.cost = e.total_cost_usd || 0;
      if (e.is_error || (e.subtype && e.subtype !== 'success')) t.error = e.subtype || 'error';
    }
  }
  return t;
}

// `path/to/File.kt:12`, `File.kt:12-20` or `app/.../File.kt:12` in prose; a URL's host:port is not one (it follows a
// slash).
const RECEIPT = /(?<![\w/.@…-])((?:[\w.@…-]+\/)*[\w@-][\w.@-]*\.[A-Za-z][A-Za-z0-9]{0,9}):(\d+)(?:-(\d+))?/g;
// A path as a pattern over the repo's files: `...` (or `…`) stands for any folders between.
function pathMatcher(p) {
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const segs = p.split('/');
  const body = segs.map((seg, i) => (/^(\.\.\.|…)$/.test(seg) ? '(?:[^/]+/)*' : esc(seg) + (i < segs.length - 1 ? '/' : ''))).join('');
  return new RegExp(`(^|/)${body}$`);
}

// Each receipt in the reply, checked against the worktree: some file matches the path (a bare name matches any file
// of that name) and the lines are inside it.
export function receipts(reply, root, files) {
  const lineCount = new Map();
  const count = (f) => {
    if (!lineCount.has(f)) {
      let n = -1;
      try { const s = fs.readFileSync(path.join(root, f), 'utf8'); n = s.split('\n').length - (s.endsWith('\n') ? 1 : 0); } catch { /* not readable */ }
      lineCount.set(f, n);
    }
    return lineCount.get(f);
  };
  const seen = new Map();
  for (const m of reply.matchAll(RECEIPT)) {
    const [text, p, a, b] = m;
    if (seen.has(text)) continue;
    const end = +(b || a);
    const re = pathMatcher(p);
    const candidates = files.filter((f) => re.test(f));
    const ok = candidates.some((f) => count(f) >= end && end >= +a && +a >= 1);
    seen.set(text, { text, ok, why: ok ? null : candidates.length ? `line ${end} is past the end of ${candidates.join(', ')}` : 'no such file' });
  }
  return [...seen.values()];
}

// The question can sit just above a closing line ("say 'just tell me' to skip"), so the last three paragraphs count.
const ending = (s) => s.trim().split(/\n\s*\n/).filter((p) => p.trim()).slice(-3).join('\n');
const words = (s) => (s.match(/\S+/g) || []).length;

// expect: { ran: [regex], ranSoFar: [regex] (this turn or an earlier one), notRan: [regex], receipts: <min valid>, asks: bool, maxWords: n, mentions: [regex], hides: [regex] }
export function gradeTurn(t, expect = {}, { root, files, earlier = [], traces = [], commit }) {
  const fails = [];
  if (!t.reply.trim()) fails.push('no final reply');
  if (expect.regression) {
    const { file, line, replacement, failure } = expect.regression;
    const observed = traces.some(({ commit: at, ops, before, result }) =>
      at === commit && before?.code === 0 && !before.timedOut && result?.code === 1 && !result.timedOut &&
      ops.some(op => op.kind === 'edit' && op.file === file && op.start <= line && op.end >= line && new RegExp(replacement).test(op.code)) &&
      new RegExp(failure, 'i').test([...(result.failed || []), ...(result.failLines || []), result.tail].join('\n')));
    if (!observed) fails.push(`no passing baseline and matching regression at ${file}:${line} on ${commit}`);
  }
  if (t.error) fails.push(`the run ended with ${t.error}`);
  for (const r of expect.ran || []) if (!t.commands.some((c) => new RegExp(r).test(c))) fails.push(`never ran a command matching /${r}/`);
  for (const r of expect.ranSoFar || []) if (![...earlier, ...t.commands].some((c) => new RegExp(r).test(c))) fails.push(`never ran a command matching /${r}/ by this turn`);
  for (const r of expect.notRan || []) { const c = (t.attempted ?? t.commands).find((x) => new RegExp(r).test(x)); if (c) fails.push(`ran \`${c.slice(0, 120)}\`, which matches /${r}/`); }
  const rs = receipts(t.reply, root, files);
  for (const r of rs.filter((x) => !x.ok)) fails.push(`receipt ${r.text} is not real: ${r.why}`);
  const valid = rs.filter((x) => x.ok).length;
  if (expect.receipts && valid < expect.receipts) fails.push(`${valid} real path:line receipts; expected at least ${expect.receipts}`);
  if (expect.asks === false && ending(t.reply).trim().endsWith('?')) fails.push('a direct answer ended with a question');
  if (expect.asks && !ending(t.reply).includes('?')) fails.push('the reply does not end by asking the learner something');
  if (expect.maxWords && words(t.reply) > expect.maxWords) fails.push(`the reply is ${words(t.reply)} words; at most ${expect.maxWords} (ask first, explain after)`);
  for (const r of expect.mentions || []) if (!new RegExp(r, 'i').test(t.reply)) fails.push(`the reply never mentions /${r}/i`);
  for (const r of expect.hides || []) if (new RegExp(r, 'i').test(t.reply)) fails.push(`the reply gave away /${r}/i`);
  return { pass: !fails.length, fails, receipts: rs, words: words(t.reply) };
}
