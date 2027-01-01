import { execFileSync } from 'node:child_process';
import { parseArgs } from 'node:util';
import { UsageError } from '../errors.mjs';
import { openRepo } from './repo.mjs';
import { snapshot } from './snapshot.mjs';
import { withScratch } from './scratch.mjs';
import { runOnce } from './probe.mjs';
import { clipLines } from './md.mjs';

const usage = `usage: learn-code contribute "<reproduction command>" --failure "<expected failure text>" --regression "<other command>"
       [--test-file <path> ...] [--include <new file> ...] [--repo .]
Checks HEAD and a snapshot of tracked working files plus explicit additions in separate scratch copies.
Carry only new or changed tests into the reproduction on HEAD. Use trusted commands only.`;

export async function contributeCommand(argv) {
  const { positionals, values: v } = parseArgs({ args: argv, allowPositionals: true, options: {
    repo: { type: 'string' }, failure: { type: 'string' }, regression: { type: 'string' },
    'test-file': { type: 'string', multiple: true }, include: { type: 'string', multiple: true }, help: { type: 'boolean' },
  } });
  if (v.help) return console.log(usage);
  const [cmd] = positionals;
  if (positionals.length !== 1 || !cmd.trim() || !v.failure?.trim() || !v.regression?.trim() || cmd.trim() === v.regression.trim())
    throw new UsageError('Give an expected failure and two distinct check commands.\n' + usage);
  const base = openRepo(v.repo || '.');
  const candidate = snapshot(base, true, v.include);
  const changes = candidate.changedFilesSince(base.commit);
  const tests = new Set(v['test-file']);
  for (const file of tests) {
    if (!changes?.has(file) || !candidate.git('ls-tree', candidate.commit, '--', ':(literal)' + file).startsWith('100'))
      throw new UsageError('Expected a new or changed regular test file in the snapshot: ' + file);
  }
  if (!changes || changes.size <= tests.size) throw new UsageError('Include a change beyond the selected tests.');

  const run = (repo, command, carryTests = false) => withScratch(repo, wt => {
    if (carryTests && tests.size) {
      execFileSync('git', ['restore', '--source=' + candidate.commit, '--worktree', '--',
        ...[...tests].map(file => ':(literal)' + file)], { cwd: wt });
    }
    return runOnce(command, wt, '', 300, repo.root);
  });
  const failed = (label, r, reason = 'failed') => {
    process.exitCode = 1;
    console.log(label + ' ' + reason + ' (' + (r.timedOut ? 'timeout' : r.signal || 'exit ' + r.code) + ').');
    if (r.failed.length) console.log(r.failed.slice(0, 10).join('\n'));
    console.log(clipLines(r.output.trim().split('\n').slice(-12).join('\n'), 12));
  };
  console.log('Base ' + base.commit + '\nWorking snapshot ' + candidate.commit);
  const before = await run(base, cmd, true);
  if (before.timedOut || !(before.code > 0 && before.code < 126) || !before.output.includes(v.failure))
    return failed('Reproduction on HEAD', before, 'did not produce the expected failure');
  console.log('Reproduced - ' + v.failure);
  for (const [label, repo, command] of [
    ['Regression on HEAD', base, v.regression],
    ['Reproduction check on the edit', candidate, cmd],
    ['Regression on the edit', candidate, v.regression],
  ]) {
    const result = await run(repo, command);
    if (result.timedOut || result.code !== 0 || result.failed.length) return failed(label, result);
    console.log(label + ' passed.');
  }
  console.log('Selected checks passed. Explain why the edit works and what the checks leave untested.');
}
