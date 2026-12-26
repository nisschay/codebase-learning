import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HOME, ROOT } from '../paths.mjs';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';

const dir = path.join(HOME, 'walkthroughs');
function validate(plan) {
  if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.repositories) ||
      !plan.repositories.length || !Array.isArray(plan.steps) || !plan.steps.length) throw new UsageError('Expected title, repositories and steps.');
  const repos = new Map();
  for (const r of plan.repositories) {
    if (!r || typeof r.path !== 'string') throw new UsageError('Each repository needs a local path.');
    if (!r.name || repos.has(r.name) || !/^[0-9a-f]{40}$/.test(r.commit || '')) throw new UsageError('Each repository needs a unique name, path and full commit SHA.');
    repos.set(r.name, openRepo(r.path, r.commit));
  }
  for (const step of plan.steps) {
    if (!step.question || !step.explanation || !Array.isArray(step.receipts) || !step.receipts.length) throw new UsageError('Each step needs a question, explanation and receipts.');
    for (const ref of step.receipts) {
      const repo = repos.get(ref.repository);
      if (!repo || !Number.isInteger(ref.line) || ref.line < 1 ||
          typeof ref.file !== 'string' || ref.file.startsWith('/') || ref.file.split('/').includes('..')) throw new UsageError('Invalid source receipt.');
      const source = repo.read(ref.file);
      if (source === null || source.length === 0 || ref.line > source.split('\n').length - (source.endsWith('\n') ? 1 : 0)) throw new UsageError('Source receipt is missing or beyond the file.');
    }
  }
}
export function walkthroughCommand(argv) {
  const [action, arg, ...rest] = argv;
  if (!action || argv.includes('--help')) return console.log('usage: learn-code walkthrough start <plan.json> | show <id> | next <id> | export <id> --out <lesson.html>\nA plan names pinned repositories and steps with questions, explanations and source receipts. next reveals the current answer and advances.');
  let state, id = arg;
  if (action === 'start') {
    const plan = JSON.parse(fs.readFileSync(arg, 'utf8'));
    if (!plan || !Array.isArray(plan.repositories)) throw new UsageError('Expected a plan with repositories.');
    plan.repositories = plan.repositories.map(r => ({ ...r, path: path.resolve(path.dirname(path.resolve(arg)), r.path) }));
    validate(plan);
    id = crypto.randomBytes(8).toString('hex');
    state = { plan, index: 0 };
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } else {
    if (!['show', 'next', 'export'].includes(action) || !/^[a-f0-9]{16}$/.test(id || '')) throw new UsageError('Choose start, show or next with a valid lesson ID.');
    state = JSON.parse(fs.readFileSync(path.join(dir, id + '.json'), 'utf8'));
    validate(state.plan);
  }
  const { plan } = state;
  if (action === 'export') {
    if (rest.length !== 2 || rest[0] !== '--out' || !rest[1]) throw new UsageError('export needs --out <lesson.html>');
    const share = { title: plan.title, repositories: plan.repositories.map(({ name, commit }) => ({ name, commit })), steps: plan.steps.map(({ question, explanation, receipts }) => ({ question, explanation, receipts: receipts.map(({ repository, file, line }) => ({ repository, file, line })) })) };
    const html = fs.readFileSync(path.join(ROOT, 'integrations/lesson.html'), 'utf8')
      .replace('/*@LESSON@*/', () => JSON.stringify(share).replace(/</g, '\\u003c'));
    fs.writeFileSync(path.resolve(rest[1]), html, { flag: 'wx' });
    return console.log('Saved lesson in ' + path.resolve(rest[1]) + '. Inspect its text before sharing. Repository folder paths and personal progress are omitted.');
  }
  const out = [`# ${plan.title}`, `Lesson ${id}`, ''];
  if (action === 'next' && state.index < plan.steps.length) {
    const step = plan.steps[state.index++];
    out.push(step.explanation, ...step.receipts.map(r => {
      const repo = plan.repositories.find(x => x.name === r.repository);
      return `${r.repository} at ${repo.commit}: ${r.file}:${r.line}`;
    }), '');
  }
  if (state.index < plan.steps.length) out.push(`Step ${state.index + 1}/${plan.steps.length}`, plan.steps[state.index].question, '', `Answer first, then run learn-code walkthrough next ${id}.`);
  else out.push('Complete. Explain the whole path in your own words, then try a timeout or a duplicate request.');
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  console.log(out.join('\n'));
}
