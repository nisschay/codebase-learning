import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { parseArgs } from 'node:util';
import { HOME, ROOT } from '../paths.mjs';
import { openRepo } from './repo.mjs';
import { UsageError } from '../errors.mjs';

const dir = path.join(HOME, 'walkthroughs');
function validate(plan) {
  if (!plan || typeof plan.title !== 'string' || !Array.isArray(plan.repositories) ||
      !plan.repositories.length || !Array.isArray(plan.steps) || !plan.steps.length) throw new UsageError('Expected title, repositories and steps.');
  for (const text of [plan.challenge, ...plan.steps.map(s => s?.principle)]) {
    if (text !== undefined && (typeof text !== 'string' || !text.trim())) throw new UsageError('Principles and the final challenge must be nonempty text.');
  }
  const repos = new Map();
  for (const r of plan.repositories) {
    if (!r || typeof r.path !== 'string') throw new UsageError('Each repository needs a local path.');
    if (typeof r.name !== 'string' || !r.name.trim() || repos.has(r.name) || !/^[0-9a-f]{40}$/.test(r.commit || '')) throw new UsageError('Each repository needs a unique name, path and full commit SHA.');
    repos.set(r.name, openRepo(r.path, r.commit));
  }
  for (const step of plan.steps) {
    if (typeof step?.question !== 'string' || !step.question.trim() || typeof step.explanation !== 'string' || !step.explanation.trim() || !Array.isArray(step.receipts) || !step.receipts.length) throw new UsageError('Each step needs a question, explanation and receipts.');
    for (const ref of step.receipts) {
      const repo = repos.get(ref?.repository);
      if (!repo || !Number.isInteger(ref.line) || ref.line < 1 ||
          typeof ref.file !== 'string' || ref.file.startsWith('/') || ref.file.split('/').includes('..')) throw new UsageError('Invalid source receipt.');
      const source = repo.read(ref.file);
      if (source === null || source.length === 0 || ref.line > source.split('\n').length - (source.endsWith('\n') ? 1 : 0)) throw new UsageError('Source receipt is missing or beyond the file.');
    }
  }
}
function changedSteps(plan) {
  const out = ['# Changes since this lesson (committed files only)'];
  const affected = new Set();
  for (const r of plan.repositories) {
    const head = openRepo(r.path);
    const files = head.changedFilesSince(r.commit);
    if (!files) throw new UsageError('Cannot compare the pinned version of ' + r.name);
    out.push(`${r.name}: ${r.commit} -> ${head.commit}`);
    for (const [i, step] of plan.steps.entries()) {
      for (const ref of step.receipts) {
        if (ref.repository === r.name && files.has(ref.file)) {
          affected.add(`Step ${i + 1}: ${r.name} / ${ref.file} (${head.has(ref.file) ? 'changed' : 'removed'})`);
        }
      }
    }
  }
  out.push(...(affected.size ? affected : ['No cited files changed.']),
    'Recheck callers and tests too. The lesson stays pinned to the original commits.');
  return out.join('\n');
}

export function walkthroughCommand(argv) {
  const [action, arg, ...rest] = argv;
  if (!action || argv.includes('--help')) return console.log('usage: learn-code walkthrough start <plan.json> [--repo name=path ...] | show <id> | next <id> | changes <id> | export <id> --out <lesson.html|lesson.json>\nA plan names pinned repositories and steps with questions, explanations and source receipts. next reveals the current answer and advances.');
  let state, id = arg;
  if (action === 'start') {
    if (!arg) throw new UsageError('start needs a plan file.');
    let plan, values;
    try {
      ({ values } = parseArgs({ args: rest, options: { repo: { type: 'string', multiple: true } } }));
      plan = JSON.parse(fs.readFileSync(arg, 'utf8'));
    } catch (e) { throw new UsageError(e.message); }
    if (!plan || !Array.isArray(plan.repositories)) throw new UsageError('Expected a plan with repositories.');
    const bindings = new Map();
    for (const pair of values.repo || []) {
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      if (i <= 0 || !pair.slice(i + 1) || !plan.repositories.some(r => r?.name === name) || bindings.has(name))
        throw new UsageError('Use --repo name=path once per named repository.');
      bindings.set(name, path.resolve(pair.slice(i + 1)));
    }
    plan.repositories = plan.repositories.map(r => {
      const local = bindings.size ? bindings.get(r?.name) :
        typeof r?.path === 'string' && r.path.trim() && path.resolve(path.dirname(path.resolve(arg)), r.path);
      if (!local) throw new UsageError('Bind each repository with --repo name=path.');
      return { ...r, path: local };
    });
    validate(plan);
    id = crypto.randomBytes(8).toString('hex');
    state = { plan, index: 0 };
    fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  } else {
    if (!['show', 'next', 'changes', 'export'].includes(action) || !/^[a-f0-9]{16}$/.test(id || '')) throw new UsageError('Use start with a lesson file or show, next, changes or export with a lesson ID.');
    const file = path.join(dir, id + '.json');
    if (!fs.existsSync(file)) throw new UsageError('Unknown lesson ID: ' + id);
    state = JSON.parse(fs.readFileSync(file, 'utf8'));
    validate(state.plan);
  }
  const { plan } = state;
  if (action === 'changes') return console.log(changedSteps(plan));
  if (action === 'export') {
    if (rest.length !== 2 || rest[0] !== '--out' || !rest[1]) throw new UsageError('export needs --out <lesson.html|lesson.json>');
    const share = {
      title: plan.title, challenge: plan.challenge,
      repositories: plan.repositories.map(({ name, commit }) => ({ name, commit })),
      steps: plan.steps.map(({ question, explanation, principle, receipts }) => ({
        question, explanation, principle, receipts: receipts.map(({ repository, file, line }) => ({ repository, file, line })),
      })),
    };
    const output = rest[1].endsWith('.json') ? JSON.stringify(share, null, 2) + '\n' : fs.readFileSync(path.join(ROOT, 'integrations/lesson.html'), 'utf8')
      .replace('/*@LESSON@*/', () => JSON.stringify(share).replace(/</g, '\\u003c'));
    try { fs.writeFileSync(path.resolve(rest[1]), output, { flag: 'wx' }); }
    catch (e) { throw new UsageError(e.code === 'EEXIST' ? 'Choose a new filename. Already exists: ' + rest[1] : e.message); }
    return console.log('Saved lesson in ' + path.resolve(rest[1]) + '. Inspect its text before sharing. Repository folder paths and personal progress are omitted.');
  }
  const out = [`# ${plan.title}`, `Lesson ${id}`, ''];
  if (action === 'next' && state.index < plan.steps.length) {
    const step = plan.steps[state.index++];
    out.push(step.explanation, ...(step.principle ? ['Principle: ' + step.principle] : []), ...step.receipts.map(r => {
      const repo = plan.repositories.find(x => x.name === r.repository);
      return `${r.repository} at ${repo.commit}: ${r.file}:${r.line}`;
    }), '');
  }
  if (state.index < plan.steps.length) out.push(`Step ${state.index + 1}/${plan.steps.length}`, plan.steps[state.index].question, '', `Answer first, then run learn-code walkthrough next ${id}.`);
  else out.push('Complete. ' + (plan.challenge || 'Explain the path from memory. Which input would test your explanation?'));
  fs.writeFileSync(path.join(dir, id + '.json'), JSON.stringify(state, null, 2), { mode: 0o600 });
  console.log(out.join('\n'));
}
