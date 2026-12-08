// Words on screen and in the voice. Pure functions, no I/O.

export const words = (s) => s.trim().split(/\s+/).filter(Boolean).length;

// Code identifiers are "id"; people say and read "ID". Applies to captions and the voice.
export const fixIds = (t) => t.replace(/\bids\b/gi, 'IDs').replace(/\bid\b/gi, 'ID');

const looksLikeCode = (t) => /[_(){}=/`]|\w\.\w/.test(t);
const unwrapBackticks = (t) => t.replace(/^`([^`]+)`$/, '$1');

// On-screen words in a visual: "ID" in prose, code left alone, and no literal Markdown backticks.
// `value` (what a run printed) and `failing` (test names) are output, never prose, so they are not touched.
export function displayVisual(v) {
  const fix = (t) => {
    if (typeof t !== 'string') return t;
    const s = unwrapBackticks(t);
    return looksLikeCode(s) ? s : fixIds(s);
  };
  const out = { ...v };
  for (const k of ['prompt', 'answer', 'subject', 'from', 'to', 'chip', 'run', 'before', 'after', 'verdict', 'guard']) out[k] = fix(v[k]);
  if (v.lines) out.lines = v.lines.map(unwrapBackticks);
  if (v.items) out.items = v.items.map((it) => ({ ...it, label: fix(it.label), note: fix(it.note) }));
  if (v.rows) out.rows = v.rows.map((r) => r.map(fix));
  if (v.columns) out.columns = v.columns.map(fix);
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}

// Respellings for the voice only; captions keep the real spelling. Each one was found by checking Kokoro's phonemes.
// This list is a seed: names and jargon specific to a video go in the storyboard's `pronounce` list instead.
export const LEXICON = [
  [/\bJSON\b/g, 'jay-son'],
  [/\bAWS\b/g, 'A W S'],
  [/\bUUIDs?\b/g, (m) => 'U U I D' + (m.endsWith('s') ? 's' : '')],
  [/\bOAuth\b/g, 'oh-auth'],
  [/\benums?\b/gi, (m) => 'ee-num' + (m.endsWith('s') ? 's' : '')],
  [/\bRedis\b/g, 'reddis'],
  [/\bSQLAlchemy\b/g, 'sequel alchemy'],
  [/\bkwargs\b/g, 'keyword arguments'],
  [/\bstdout\b/g, 'standard out'],
  [/\bnginx\b/gi, 'engine X'],
  [/\bgzip\b/gi, 'gee-zip'],
  [/\bCLI\b/g, 'C L I'],
  [/\bPRs\b/g, 'P Rs'],
  [/\bonboard(ed|ing|s)?\b/gi, (m) => 'on-board' + m.slice(7)],
  [/\bautofill(ed|s)?\b/gi, (m) => 'auto-fill' + m.slice(8)],
];

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The text the voice reads: IDs fixed, then the storyboard's own respellings, then the seed list.
export function speakable(text, pronounce = []) {
  let t = fixIds(text);
  // Longest words first, so "Celery's" is respelled before "Celery".
  for (const { word, say } of [...pronounce].sort((a, b) => b.word.length - a.word.length)) {
    // Not \b: a word like "C++" or ".NET" starts or ends with a non-word character.
    t = t.replace(new RegExp('(?<![\\w])' + escapeRe(word) + '(?![\\w])', 'g'), say);
  }
  for (const [re, to] of LEXICON) t = t.replace(re, to);
  return t;
}

// Words that are respellings already given (they are expected to be unknown to the voice's dictionary).
export function knownRespellings(pronounce = []) {
  return new Set(pronounce.flatMap((p) => [p.word, ...p.say.split(/[\s-]+/)]).map((w) => w.toLowerCase().replace(/'s$/, '')));
}
