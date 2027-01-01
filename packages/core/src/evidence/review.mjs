import { parseArgs } from 'node:util';
import { openRepo, repoOption } from './repo.mjs';
import { snapshot } from './snapshot.mjs';
import { UsageError } from '../errors.mjs';

export function reviewCommand(argv) {
  const { values: v } = parseArgs({ args: argv, options: {
    predict: { type: 'boolean' }, repo: { type: 'string' }, base: { type: 'string' }, ref: { type: 'string' },
    working: { type: 'boolean' }, staged: { type: 'boolean' },
    include: { type: 'string', multiple: true }, help: { type: 'boolean', short: 'h' },
  } });
  if (v.help) return console.log('usage: learn-code review [--predict] [--working | --staged | --ref <sha>] [--base <sha>] [--include <new file>] [--repo .]\nCaptures the exact diff for the agent to review. Defaults to saved tracked changes against HEAD.');
  if ([v.working, v.staged, v.ref !== undefined].filter(Boolean).length > 1 ||
      (v.include && (v.staged || v.ref))) throw new UsageError('Choose one version. --include requires working files.');
  const head = openRepo(v.repo || '.');
  const selected = v.ref !== undefined ? openRepo(head.root, v.ref) : snapshot(head, !v.staged, v.include);
  const base = openRepo(head.root, v.base ?? (v.ref !== undefined ? selected.commit + '^1' : 'HEAD'));
  if (v.predict) {
    const changed = selected.changedFilesSince(base.commit);
    if (!changed) throw new UsageError('Could not compare selected revisions.');
    return console.log([
      '# Predict the impact', 'Base commit: ' + base.commit, 'Reviewed commit: ' + selected.commit,
      ...[...changed].map(f => '- ' + f),
      changed.size ? 'Which caller could observe a different result? Predict a failure and name a test that would catch it.' : 'No differences in the selected files.',
      'Reveal this snapshot: learn-code review --ref ' + selected.commit + ' --base ' + base.commit + repoOption(head),
    ].join('\n'));
  }
  const diff = head.git('diff', '--no-ext-diff', '--no-textconv', '--no-renames', base.commit, selected.commit, '--');
  console.log([
    '# Review this change', '', 'Base commit: ' + base.commit, 'Reviewed commit: ' + selected.commit,
    'Version: ' + selected.ref, '', diff ? diff : 'No differences in the selected files.',
    '', 'The agent should trace the changed behavior, callers and tests. Ask one prediction about the most consequential failure before explaining it. Check the same test on both commits with learn-code trace --ref <SHA>. Separate observed results, inspection and uncertainty. A correct prediction does not prove the change is safe.',
  ].join('\n'));
}
