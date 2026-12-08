// Compact markdown for evidence packs. The reader is often a small model, so output is plain, labelled and bounded:
// every list says how many items it left out, and nothing is cut without saying so.

export const cell = (s) => String(s ?? '').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ').trim();

export function table(headers, rows) {
  if (!rows.length) return '';
  return [`| ${headers.join(' | ')} |`, `|${headers.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');
}

// A fence longer than any backtick run inside, so code with ``` in it still renders.
export function code(text, lang = '') {
  const longest = Math.max(2, ...[...String(text).matchAll(/`+/g)].map((m) => m[0].length));
  const f = '`'.repeat(longest + 1);
  return `${f}${lang}\n${String(text).replace(/\n+$/, '')}\n${f}`;
}

export function clip(text, max) {
  const s = String(text ?? '').trim();
  return s.length > max ? s.slice(0, max).replace(/\s+\S*$/, '') + ` [... ${s.length - max} more characters cut]` : s;
}

// One line, cut short with "..." (for table cells and headings).
export const short = (text, max) => { const s = String(text ?? '').replace(/\s+/g, ' ').trim(); return s.length > max ? s.slice(0, max - 3).trimEnd() + '...' : s; };

export function clipLines(text, max) {
  const lines = String(text ?? '').replace(/\n+$/, '').split('\n');
  return lines.length > max ? [...lines.slice(0, max), `[... ${lines.length - max} more lines cut]`].join('\n') : lines.join('\n');
}

export const more = (shown, total, what = 'more') => (total > shown ? `\n(${total - shown} ${what} not shown)` : '');

// Numbered source lines, as an editor shows them.
export function numbered(text, start, end) {
  const lines = text.split('\n');
  const width = String(end).length;
  return lines.slice(start - 1, end).map((l, i) => `${String(start + i).padStart(width)}  ${l}`).join('\n');
}

// The file's extension as the fence's info string: markdown renderers know most extensions as language names.
export const fenceFor = (file) => ((/\.([A-Za-z0-9+]+)$/.exec(file) || [])[1] || '').toLowerCase();

export const plural = (n, word, many = word + 's') => `${n} ${n === 1 ? word : many}`;
