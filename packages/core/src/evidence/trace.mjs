// `learn-code trace "<command>" --probe ... --edit ... [--baseline]`: run the repo's own command in a scratch worktree
// with lines the agent wrote added or replaced, and show what really happened. The agent knows the language and the
// test runner; learn-code only applies the lines, runs, collects and cleans up (probe.mjs).
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { openRepo, repoFolder } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { snapshot } from './snapshot.mjs';
import { probeRun, renderProbe, MARK } from './probe.mjs';

const TRACE_USAGE = `usage: learn-code trace "<command>" [--probe '<file>:<line>=<code>']... [--edit '<file>:<start>[-<end>]=<code>']...
                        [--baseline] [--cwd <folder>] [--repo .] [--ref HEAD | --staged | --working [--include <file>]] [--timeout 300] [--show 8]
  Runs <command> (a shell command, usually the repo's own test command narrowed to one test) in a scratch worktree of
  the commit with your lines added or replaced, shows what happened, and removes the worktree. You write the lines in
  the file's own language; learn-code never parses code.

  --probe '<file>:<line>=<code>'   insert <code> before that line. Put ${MARK} at the start of what it prints; every
                                   printed line is collected from the output and from any JUnit XML report the run
                                   writes (per test, where the report says which). Repeatable.
      Swift   --probe 'Sources/Otp/Otp.swift:42=print("${MARK} code=\\(code) verifying=\\(state.isVerifying)")'
      Kotlin  --probe 'app/src/main/.../OtpViewModel.kt:126=println("${MARK} before=$before")'
      Ruby    --probe 'app/models/order.rb:30=puts "${MARK} total=#{total.inspect}"'
      Python  --probe 'billing/charge.py:88=print("${MARK}", repr(amount), flush=True)'
  --edit '<file>:<start>[-<end>]=<code>'   replace those lines with <code>; empty code deletes them. Make a dependency
                                   fail (a throw, an error result), remove a guard, or try a change. Repeatable.
  --baseline   run the selected version first unchanged, then with the edits, and report what fails only with them
               (Chesterton's fence: --edit '<file>:<start>-<end>=' --baseline shows what depends on those lines)
  --cwd        run the command from this folder of the repository instead of its root

  --staged tests the index. --working tests tracked files as saved, including staged additions.
  --include adds a single untracked, non-ignored file to --working (repeatable). These snapshots write
  local git objects without moving HEAD. Omit probes and edits to run the command unchanged.
  Line numbers are relative to the chosen version. Code without its own indentation takes the line's. Quote the code with
  single quotes in the shell, and use \\n inside $'...' for several lines.`;

export async function traceCommand(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, strict: true, allowPositionals: true, options: {
      staged: { type: 'boolean' }, working: { type: 'boolean' }, include: { type: 'string', multiple: true },
      repo: { type: 'string' }, ref: { type: 'string' }, probe: { type: 'string', multiple: true }, edit: { type: 'string', multiple: true },
      baseline: { type: 'boolean' }, cwd: { type: 'string' }, timeout: { type: 'string' }, show: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  } catch (e) { throw new UsageError(e.message); }
  const v = o.values;
  if (v.help) return console.log(TRACE_USAGE);
  if (o.positionals.length !== 1) throw new UsageError(`trace takes one quoted command, e.g. learn-code trace "npm test -- otp" --probe '<file>:<line>=<code>'${o.positionals.length > 1 ? ` (got ${o.positionals.length} words: quote the whole command)` : ''}`);
  const timeoutSec = v.timeout ? Number(v.timeout) : 300;
  if (!(timeoutSec > 0)) throw new UsageError('--timeout must be a number of seconds');
  const show = v.show ? Number(v.show) : 8;
  if (!(show > 0)) throw new UsageError('--show must be a positive number');
  if ([v.staged, v.working, v.ref !== undefined].filter(Boolean).length > 1) throw new UsageError('choose one of --ref, --staged or --working');
  if (v.include && !v.working) throw new UsageError('--include requires --working');
  if (v.baseline && !v.probe && !v.edit) throw new UsageError('--baseline needs a probe or edit to compare');
  const base = openRepo(v.repo || '.', v.ref || 'HEAD');
  const repo = v.working || v.staged ? snapshot(base, v.working, v.include) : base;
  const r = await probeRun(repo, { cmd: o.positionals[0], cwd: repoFolder(repo, v.cwd), probes: v.probe || [], edits: v.edit || [], baseline: !!v.baseline, timeoutSec });
  process.stdout.write(renderProbe(r, { showN: show }));
  const id = logRun(r, process.env.LEARN_CODE_TRACE_LOG);
  if (id) process.stdout.write(`\nThis run is logged as \`${id}\`: cite it as the \`run\` of a scene that shows what it printed or what failed.\n`);
}

// While a video is written, every run is kept (LEARN_CODE_TRACE_LOG names the folder), so the storyboard checks can
// confirm that each value and test result on screen is one a real run produced. Returns the run's id (t1, t2, ...).
function logRun(r, dir) {
  if (!dir) return null;
  fs.mkdirSync(dir, { recursive: true });
  const run = (x) => x && { code: x.code, timedOut: x.timedOut, failed: x.failed, ...(x.failLines ? { failLines: x.failLines } : {}), tail: x.output.trimEnd().split('\n').slice(-15).join('\n') };
  const record = (id) => JSON.stringify({
    id, cmd: r.cmd, cwd: r.cwd, commit: r.repo.commit,
    ops: r.ops.map((o) => ({ kind: o.kind, file: o.file, start: o.start, end: o.end, code: o.code })),
    hits: r.hits.map((h) => ({ probe: h.id + 1, value: h.value, test: h.test })),
    before: run(r.before), result: run(r.result),
  }, null, 2);
  // 'wx' claims the id, so two runs at once never share one.
  for (let n = 1; ; n++) {
    try { fs.writeFileSync(path.join(dir, `t${n}.json`), record(`t${n}`), { flag: 'wx' }); return `t${n}`; } catch (e) { if (e.code !== 'EEXIST') throw e; }
  }
}
