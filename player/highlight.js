// Syntax colours by file extension, shared by the video player and the reading page. Defines hi(raw, file) -> HTML.
const hesc = (s) => String(s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const KW = {
  py: 'async await def return if not or and in for while try except finally raise class None True False with as lambda is else elif from import yield pass',
  js: 'async await function return if else for while try catch finally throw class new const let var import export from default null undefined true false this of in yield',
  go: 'func return if else for range go defer select case switch type struct interface package import var const nil true false chan map',
  kt: 'fun return if else for while try catch finally throw class object val var import package null true false suspend when is in as override data private public internal protected open abstract sealed companion lateinit const inline this super interface enum new static final void',
  sw: 'func return if else guard for while repeat do try catch throw throws rethrows class struct enum protocol extension let var import nil true false async await actor self Self private public internal fileprivate open static final override init deinit in is as some any switch case default where defer',
};
const LANG = {py: 'py', js: 'js', mjs: 'js', ts: 'js', tsx: 'js', jsx: 'js', go: 'go', kt: 'kt', kts: 'kt', java: 'kt', swift: 'sw', dart: 'js'};
const reCache = {};
// Prose (notes, logs, docs) keeps plain text: only `code spans` and headings stand out.
const PROSE = /\.(md|txt|log|rst|csv)$|^[^.]+$/i;
function prose(raw) {
  if (/^\s*#{1,6}\s/.test(raw)) return '<span style="color:#F2EDE4;font-weight:700">' + hesc(raw) + '</span>';
  return raw.split(/(`[^`]+`)/).map((p, k) => k % 2 ? '<span class="st">' + hesc(p.slice(1, -1)) + '</span>' : hesc(p)).join('');
}
function hi(raw, file) {
  if (PROSE.test(file.split('/').pop())) return prose(raw);
  const lang = LANG[file.split('.').pop()] || 'js';
  const re = reCache[lang] ??= new RegExp('(' + (lang === 'py' ? '#' : '\\/\\/') + '.*$)|("(?:[^"\\\\]|\\\\.)*"|\'(?:[^\'\\\\]|\\\\.)*\'|`[^`]*`)|\\b(' + KW[lang].split(' ').join('|') + ')\\b|\\.([A-Za-z_]\\w*)(?=\\()', 'g');
  re.lastIndex = 0;
  let out = '', last = 0, m;
  while ((m = re.exec(raw))) {
    out += hesc(raw.slice(last, m.index));
    if (m[1]) out += '<span class="cm">' + hesc(m[1]) + '</span>';
    else if (m[2]) out += '<span class="st">' + hesc(m[2]) + '</span>';
    else if (m[3]) out += '<span class="kw">' + m[3] + '</span>';
    else out += '.<span class="fn">' + hesc(m[4]) + '</span>';
    last = re.lastIndex;
  }
  return out + hesc(raw.slice(last));
}

