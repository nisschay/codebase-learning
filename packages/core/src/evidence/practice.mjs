import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { ROOT } from '../paths.mjs';
import { UsageError } from '../errors.mjs';
import { openRepo } from './repo.mjs';
import { drillCommand } from './drill.mjs';

export async function practiceCommand(argv) {
  const { positionals: [action, id], values } = parseArgs({ args: argv, allowPositionals: true,
    options: { repo: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  if (!action || values.help) return console.log(`usage: learn-code practice list | show <id> | start <id> --repo <clone>
Clone the named public project and install its test dependencies before starting.`);
  const entries = JSON.parse(fs.readFileSync(path.join(ROOT, 'library/practice.json')));
  if (action === 'list') return console.log(entries.map(x => `${x.id} - ${x.title} (${x.repository})`).join('\n'));
  const entry = entries.find(x => x.id === id);
  if (!entry) throw new UsageError('Unknown exercise. Run learn-code practice list.');
  if (action === 'show') return console.log(`# ${entry.title}

${entry.symptom}

Repository: https://github.com/${entry.repository}
Setup in its clone: ${entry.setup}
Start: learn-code practice start ${id} --repo <clone>`);
  if (action !== 'start') throw new UsageError('Choose list, show or start.');
  const repo = openRepo(values.repo || '.', 'HEAD');
  const remote = repo.gitOk('remote', 'get-url', 'origin') || '';
  if (!remote.replace(/\.git$/, '').endsWith('/' + entry.repository) &&
      !remote.replace(/\.git$/, '').endsWith(':' + entry.repository)) throw new UsageError('This exercise needs a clone of ' + entry.repository);
  console.log(`# ${entry.title}

${entry.symptom}
`);
  await drillCommand(['replay', entry.command, '--repo', repo.root, '--fix', entry.fix,
    ...entry.tests.flatMap(f => ['--test-file', f])], entry);
}
