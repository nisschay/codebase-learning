// `learn-code trace "<command>" --probe ... --edit ... [--baseline]`: run the repo's own command in a scratch worktree
// with lines the agent wrote added or replaced, and show what really happened. The agent knows the language and the
// test runner; learn-code only applies the lines, runs, collects and cleans up (probe.mjs).
import { parseArgs } from 'node:util';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';
import { probeRun, renderProbe, MARK } from './probe.mjs';

export const TRACE_USAGE = `usage: learn-code trace "<command>" [--probe '<file>:<line>=<code>']... [--edit '<file>:<start>[-<end>]=<code>']...
                        [--baseline] [--cwd <folder>] [--repo .] [--ref HEAD] [--timeout 300] [--show 8]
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
  --baseline   run the command first as committed, then with the changes, and report what fails only with them
               (Chesterton's fence: --edit '<file>:<start>-<end>=' --baseline shows what depends on those lines)
  --cwd        run the command from this folder of the repository instead of its root

  Line numbers are the committed file's. Code without its own indentation takes the line's. Quote the code with
  single quotes in the shell, and use \\n inside $'...' for several lines.`;

export async function traceCommand(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, strict: true, allowPositionals: true, options: {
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
  const repo = openRepo(v.repo || '.', v.ref || 'HEAD');
  const r = await probeRun(repo, { cmd: o.positionals[0], cwd: (v.cwd || '').replace(/^\.\/?/, ''), probes: v.probe || [], edits: v.edit || [], baseline: !!v.baseline, timeoutSec });
  process.stdout.write(renderProbe(r, { showN: show }));
}
