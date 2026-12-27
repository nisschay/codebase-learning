// The runner behind `learn-code trace`: the language-neutral way to see real values and real failures.
// The teaching agent writes the lines it wants in the file's own language (a print, a throw, a changed condition, a
// deletion); this puts them into a scratch worktree of the commit, runs the repo's own command there with a time
// limit, collects what the probes printed (from the output and from any JUnit-style XML report the run wrote), and
// removes the worktree. Nothing here knows a language or a test runner: the agent does.
import fs from 'node:fs';
import path from 'node:path';
import { repoPath, run, lineCount } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { withScratch, runBounded } from './scratch.mjs';
import { code, plural, short, clipLines } from './md.mjs';

export const MARK = '@@LC@@';
const tag = (i) => `[[learn-code p${i}]]`;
const HIT = /\[\[learn-code p(\d+)\]\][ \t]?(.*)/g;

// `<file>:<line>=<code>` (a probe, inserted before the line) or `<file>:<start>[-<end>]=<code>` (an edit that replaces
// those lines; empty code deletes them). Code may span lines. Line numbers are the committed file's.
export function parseOps(repo, probes = [], edits = []) {
  const ops = [];
  const parse = (spec, kind) => {
    const m = /^(.+?):(\d+)(?:-(\d+))?=([\s\S]*)$/.exec(spec);
    if (!m) throw new UsageError(`--${kind} takes <file>:<line>${kind === 'edit' ? '[-<end>]' : ''}=<code>, got ${JSON.stringify(short(spec, 80))}`);
    const file = repoPath(repo, m[1]);
    if (!repo.git('ls-tree', repo.commit, '--', ':(literal)' + file).startsWith('100')) throw new UsageError('Only regular files can be probed or edited');
    const text = repo.read(file);
    if (text === null) throw new UsageError(`${file} is binary or unreadable at ${repo.short}`);
    const total = lineCount(text);
    const start = +m[2], end = m[3] ? +m[3] : start;
    if (kind === 'probe' && m[3]) throw new UsageError(`--probe goes before one line (${file}:${start}); use --edit to replace a range`);
    if (start < 1 || end < start || end > total) throw new UsageError(`${file} has ${total} lines at ${repo.short}; asked for ${start}${end > start ? '-' + end : ''}`);
    if (kind === 'probe' && !m[4].includes(MARK)) {
      throw new UsageError(`--probe ${file}:${start}: put ${MARK} at the start of the text it prints, so its output can be found, e.g. ` +
        `print("${MARK} code=\\(code)") in Swift, println("${MARK} code=$code") in Kotlin, puts "${MARK} code=#{code}" in Ruby, ` +
        `console.log("${MARK}", code) in JavaScript`);
    }
    ops.push({ kind, file, start, end, code: m[4], lines: text.split('\n') });
  };
  probes.forEach((s) => parse(s, 'probe'));
  edits.forEach((s) => parse(s, 'edit'));
  if (!ops.length) throw new UsageError('give at least one --probe or --edit');
  // Edits must not overlap each other. A probe may sit before the first line of an edit (it goes in above the new
  // lines), but not on a later line of it: those lines are replaced, and the probe with them.
  const ed = ops.filter((o) => o.kind === 'edit').sort((a, b) => a.file.localeCompare(b.file) || a.start - b.start);
  for (let i = 1; i < ed.length; i++) if (ed[i].file === ed[i - 1].file && ed[i].start <= ed[i - 1].end) throw new UsageError(`--edit ${ed[i].file}:${ed[i].start} overlaps the edit at line ${ed[i - 1].start}`);
  for (const p of ops.filter((o) => o.kind === 'probe')) {
    const e = ed.find((x) => x.file === p.file && p.start > x.start && p.start <= x.end);
    if (e) throw new UsageError(`--probe ${p.file}:${p.start} is inside the lines --edit ${p.file}:${e.start}-${e.end} replaces; put it before line ${e.start}, or in the edit's own code`);
  }
  ops.filter((o) => o.kind === 'probe').forEach((o, i) => { o.id = i; });
  return ops;
}

// The new text of each changed file. Code without its own indentation takes the indentation of the line it goes
// before (or replaces), so the agent does not have to count spaces; every op uses the committed line numbers.
// Each op gets `applied`: the lines as they went in.
export function applyOps(ops) {
  const out = new Map();
  for (const file of new Set(ops.map((o) => o.file))) {
    const mine = ops.filter((o) => o.file === file);
    const lines = [...mine[0].lines];
    // Bottom-up, so earlier line numbers stay valid; at one line the edit applies first, then its probe above it.
    const order = [...mine].sort((a, b) => b.start - a.start || (a.kind === 'edit' ? -1 : 1));
    for (const o of order) {
      const indent = /^\s*/.exec(o.lines[o.start - 1] || '')[0];
      const body = o.code === '' ? [] : o.code.split('\n').map((l) => (/^\s/.test(l) || !l ? l : indent + l));
      o.applied = o.kind === 'probe' ? body.map((l) => l.split(MARK).join(tag(o.id))) : body;
      if (o.kind === 'probe') lines.splice(o.start - 1, 0, ...o.applied);
      else lines.splice(o.start - 1, o.end - o.start + 1, ...o.applied);
    }
    out.set(file, lines.join('\n'));
  }
  return out;
}

// Every .xml file under `dir`, with its modification time. Taken before a run, so the reports the run wrote are the
// files that are new or changed after it: a checkout gives committed files a fresh time too, so time alone can't tell.
const MAX_DEPTH = 12, MAX_FILES = 2000;
function xmlFiles(dir) {
  const files = new Map();
  const walk = (d, depth) => {
    if (depth > MAX_DEPTH || files.size > MAX_FILES) return;
    let entries;
    try { entries = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.isSymbolicLink() || e.name === '.git') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (e.name.endsWith('.xml')) {
        try { files.set(p, fs.statSync(p).mtimeMs); } catch { /* gone */ }
      }
    }
  };
  walk(dir, 0);
  return files;
}

// JUnit-style XML reports (most test runners can write one; Gradle always does) that are new or changed since
// `before` (from xmlFiles). [{ suite, name, failed, out }]: `out` is what the test printed, which some runners keep
// out of the console.
function junitReports(dir, before) {
  const files = [...xmlFiles(dir)].filter(([p, t]) => before.get(p) !== t).map(([p]) => p);
  const cases = [];
  for (const f of files) {
    let xml;
    try { xml = fs.readFileSync(f, 'utf8'); } catch { continue; }
    if (!/<testsuite[\s>]/.test(xml)) continue;
    const suiteOut = [];
    for (const m of xml.matchAll(/<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g)) {
      const attr = (k) => (new RegExp(`\\b${k}="([^"]*)"`).exec(m[1]) || [])[1] || '';
      const body = m[3] || '';
      cases.push({ suite: unxml(attr('classname')), name: unxml(attr('name')), skipped: /<skipped\b/.test(body), failed: /<(failure|error)\b/.test(body), out: textOf(body, 'system-out') + textOf(body, 'system-err') });
    }
    // Output printed outside any one test (Gradle puts it all at the suite level).
    for (const tag of ['system-out', 'system-err']) {
      const outside = xml.replace(/<testcase\b[\s\S]*?(\/>|<\/testcase>)/g, '');
      suiteOut.push(textOf(outside, tag));
    }
    const rest = suiteOut.join('');
    if (rest.trim()) cases.push({ suite: null, name: null, failed: false, out: rest });
  }
  return cases;
}

const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
function textOf(xml, tag) {
  return [...xml.matchAll(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g'))].map((m) => {
    const c = /^\s*<!\[CDATA\[([\s\S]*)\]\]>\s*$/.exec(m[1]);
    return c ? c[1] : unxml(m[1]);
  }).join('\n');
}

// Every line a probe printed, from the command's output and from the reports. A report repeats what the console
// already showed for some runners, so a line seen in both counts once.
function probeHits(output, reports = []) {
  const hits = [];
  const seen = new Set();
  const scan = (text, test) => {
    for (const m of text.matchAll(HIT)) {
      const value = m[2].replace(/\s+$/, '');
      hits.push({ id: +m[1], value, test });
      seen.add(`${m[1]}\x00${value}`);
    }
  };
  scan(output || '', null);
  const fromConsole = new Set(seen);
  for (const c of reports) {
    for (const m of (c.out || '').matchAll(HIT)) {
      const value = m[2].replace(/\s+$/, '');
      if (fromConsole.has(`${m[1]}\x00${value}`)) continue;
      hits.push({ id: +m[1], value, test: c.name ? `${c.suite ? c.suite.split('.').pop() + ' > ' : ''}${c.name}` : null });
    }
  }
  return hits;
}

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');
const stripAnsi = (s) => s.replace(ANSI, '');
const testName = c => c.suite ? c.suite + ' > ' + c.name : c.name;
const failedTests = reports => [...new Set(reports.filter(c => c.failed).map(testName))];

export async function runOnce(cmd, wt, cwd, timeoutSec, root) {
  const before = xmlFiles(wt);
  const r = await runBounded(cmd, { cwd: path.join(wt, cwd || ''), timeoutSec, root });
  r.output = stripAnsi(r.output || '');
  r.reports = junitReports(wt, before);
  r.failed = failedTests(r.reports);
  return r;
}

// Runs `cmd` (a shell string) in a scratch worktree with the ops applied. With baseline, runs it first without them,
// in a separate worktree so build artifacts cannot mask same-size edits.
export async function probeRun(repo, { cmd, cwd = '', probes = [], edits = [], baseline = false, timeoutSec = 300 }) {
  const ops = probes.length || edits.length ? parseOps(repo, probes, edits) : [];
  const changed = applyOps(ops);
  const dirty = [...changed.keys()].filter((f) => repo.ref === 'HEAD' && run('git', ['-C', repo.root, 'diff', '--quiet', 'HEAD', '--', f]).code !== 0);
  const before = baseline ? await withScratch(repo, wt => runOnce(cmd, wt, cwd, timeoutSec, repo.root)) : null;
  const result = await withScratch(repo, async (wt) => {
    for (const [f, text] of changed) fs.writeFileSync(path.join(wt, f), text);
    // The committed run shows how long the command takes, so a change that loops forever is stopped soon after.
    const limit = before && !before.timedOut ? Math.min(timeoutSec, Math.max(30, Math.ceil(before.seconds * 5))) : timeoutSec;
    return runOnce(cmd, wt, cwd, limit, repo.root);
  });
  if (before) result.failLines = failLines(before, result);
  return { repo, cmd, cwd, ops, before, result, hits: probeHits(result.output, result.reports), dirty };
}

// Without a test report, the names of failing tests are somewhere in the output, often far above its end. Every runner
// prints a failing test on a line saying so, and a run with the changes differs from the one without only there, so:
// the lines only the changed run printed that mention a failure.
const FAILS = /\b(fail(s|ed|ure|ing)?|errors?)\b|[✗✖×]/i;
export function failLines(before, result, max = 15) {
  const seen = new Set(before.output.split('\n').map((l) => l.trim()));
  return [...new Set(result.output.split('\n').map((l) => l.trim()).filter((l) => l && FAILS.test(l) && !seen.has(l)))].slice(0, max).map((l) => short(l, 200));
}

const exitOf = (r) => (r.timedOut ? `stopped after the time limit (${r.seconds}s)` : `exit code ${r.code} in ${r.seconds}s`);
const tail = (r, n = 30) => code(clipLines(r.output.trimEnd().split('\n').slice(-n).join('\n') || '(no output)', n), '');

export function renderProbe({ repo, cmd, cwd, ops, before, result, hits, dirty }, { showN = 8 } = {}) {
  if (!ops.length) return [`# Trace: \`${cmd}\``, '', `Ran ${repo.ref} (${repo.short}) in a scratch worktree. ${exitOf(result)}.`,
    ...(result.failed.length ? ['Failing tests in reports:', ...result.failed.slice(0, 15).map(name => '- ' + name)] : []), '', tail(result), ''].join('\n');
  const out = [`# Trace: \`${cmd}\`${cwd ? ` in \`${cwd}\`` : ''}`, '',
    `Ran ${repo.commit.slice(0, 10)} (\`${repo.ref}\`) ${before ? 'unchanged and then with these edits in separate scratch worktrees' : 'with these edits in a scratch worktree'}. Removed the scratch copies after the run.`];
  if (dirty.length) out.push('', `Note: ${dirty.join(', ')} ${dirty.length === 1 ? 'has' : 'have'} uncommitted changes; this ran the committed version, and line numbers are the committed file's.`);
  out.push('', '## What changed in the scratch copy', '');
  for (const o of ops) {
    const where = `${o.file}:${o.start}${o.end > o.start ? '-' + o.end : ''}`;
    const diff = [...(o.kind === 'edit' ? o.lines.slice(o.start - 1, o.end).map((l) => '- ' + l) : []), ...o.applied.map((l) => '+ ' + l), ...(o.kind === 'probe' ? ['  ' + o.lines[o.start - 1]] : [])];
    out.push(`${o.kind === 'probe' ? `Probe ${o.id + 1}, before` : o.code === '' ? 'Deleted' : 'Replaced'} ${where}:`, '', code(diff.join('\n'), 'diff'), '');
  }

  const probes = ops.filter((o) => o.kind === 'probe');
  if (probes.length) {
    out.push('## What the probes printed', '');
    for (const p of probes) {
      const mine = hits.filter((h) => h.id === p.id);
      const at = `${p.file}:${p.start}`;
      if (!mine.length) {
        const why = 'nothing the command ran reached that line, or the runner hid the output of passing tests (most have a flag that shows it, or can write a JUnit XML report, which is read too). Check which before concluding the line is not reached';
        if (result.code === 127) { out.push(`**Probe ${p.id + 1} (${at}) never printed**: the command did not run (below).`, ''); continue; }
        out.push(`**Probe ${p.id + 1} (${at}) never printed.** ${result.code !== 0 && !result.timedOut ? `The command failed: if the end of its output (below) is a build or syntax error, fix the probe and run again; otherwise either ${why}.` : `Either ${why}: the end of the output (below) says how many tests ran.`}`, '');
        continue;
      }
      out.push(`**Probe ${p.id + 1} (${at}) printed ${plural(mine.length, 'time')}:**`, '');
      const shown = mine.slice(0, showN).map((h, n) => `#${n + 1} ${h.test ? `[${h.test}] ` : ''}${short(h.value, 200)}`);
      out.push(code(shown.join('\n') + (mine.length > shown.length ? `\n[... ${mine.length - shown.length} more; --show ${mine.length} lists them]` : ''), ''), '');
    }
  }

  out.push('## The run', '');
  // 127 is the shell's own code for a command it could not find, in every language and on every runner.
  if ([before, result].some((r) => r && r.code === 127)) out.push('**The shell could not find the command (exit code 127).** Nothing ran. Use the command the repository runs its tests with: read its build files, package scripts or CI. The checkout\'s installed tools (`node_modules/.bin`, a virtualenv) are on PATH here even when your own shell cannot see them.', '');
  if (before) {
    const newly = result.failed.filter((t) => !before.failed.includes(t));
    const passed = new Set(result.reports.filter(c => c.name && !c.failed && !c.skipped).map(testName));
    const fixed = before.failed.filter(t => passed.has(t) && !result.failed.includes(t));
    out.push(`- ${repo.snapshot || 'As committed'}: ${exitOf(before)}${before.reports.some((c) => c.name) ? `; ${plural(before.failed.length, 'test')} failed` : ''}.`,
      `- With the changes: ${exitOf(result)}${result.reports.some((c) => c.name) ? `; ${plural(result.failed.length, 'test')} failed` : ''}.`, '');
    const beforeBad = before.timedOut || before.code !== 0 || before.failed.length > 0;
    if (beforeBad && !newly.length) {
      out.push('**Inconclusive**: the command already fails (or times out) before the edits, so this run cannot show what the changes break. Fix the command first (the end of the original output is below), or pick one that passes.', '', tail(before), '');
    } else if (result.timedOut) {
      out.push(`**The edited run timed out.** It exceeded the limit after ${result.seconds}s. Check for a slow build or a loop.`, '', tail(result), '');
    } else if (result.code === 0 && !newly.length) {
      out.push('**This command did not detect a failure.** Confirm the edited path ran with a visible probe. Linked tools or editable installs may load the original checkout. A passing command alone cannot establish coverage.', '');
    } else if (result.code === 0) {
      out.push('**The shell exited successfully but reports show new failures.**', ...newly.slice(0, 15).map(t => '- ' + t), '');
    } else {
      out.push(`${beforeBad ? '**Both runs failed.**' : '**The changes make the command fail.**'}${newly.length ? ' Tests that fail only with the changes:' : ' Read the end of the output to see what failed and why (a build error means the code needs these lines to compile at all):'}`, '');
      if (newly.length) out.push(...newly.slice(0, 15).map((t) => `- ${t}`), newly.length > 15 ? `- and ${newly.length - 15} more` : '', '');
      else if (result.failLines.length) out.push('', 'Lines only the run with the changes printed that mention a failure (the failing tests are usually named here):', '', code(result.failLines.join('\n'), ''), '', 'End of the output:');
      out.push(tail(result), '');
    }
    if (fixed.length) out.push(`Tests that failed before the edits and pass with the changes: ${fixed.slice(0, 8).join(', ')}.`, '');
  } else {
    out.push(`${exitOf(result)[0].toUpperCase()}${exitOf(result).slice(1)}${result.reports.some((c) => c.name) ? `; ${plural(result.reports.filter((c) => c.name).length, 'test')} in reports, ${result.failed.length} failed` : ''}.`, '');
    if (result.failed.length) out.push('Failing tests:', ...result.failed.slice(0, 15).map((t) => `- ${t}`), '');
    const silent = probes.some((p) => !hits.some((h) => h.id === p.id));
    if (result.code === 0 && !result.timedOut && silent) out.push('End of the output:', '', tail(result, 15), '');
    if (result.code !== 0 || result.timedOut) {
      out.push('End of the output:', '', tail(result), '');
      if (result.code !== 127 && !ops.some((o) => o.kind === 'edit')) out.push('Run with `--baseline` to check whether the command also fails without these probes.', '');
    }
  }
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}
