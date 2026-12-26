// `learn-code-media render --run <slug or folder>`: voice, stills and video for a saved storyboard, without asking Claude.
// Useful after a player or voice change, or after editing storyboard.json by hand.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import { RUNS, expandHome } from './paths.mjs';
import { validate, prepare, loadRuns } from './storyboard.mjs';
import { limitsFor, DEFAULT_BRIEF } from './learning.mjs';
import { layoutCheck } from './render.mjs';
import { finish } from './finish.mjs';
import { log } from './learn.mjs';
import { UsageError } from 'learn-code/errors';

const RENDER_USAGE = `usage: learn-code-media render --run <slug or folder> [--repo <path>] [--no-video] [--check-only]
  Voices, checks and renders a saved storyboard again, without asking Claude: after editing storyboard.json, or after
  a change to the player or the voice. Only scenes whose words changed are voiced again.
  --run <slug|folder>  a run under ${RUNS}, or its folder
  --repo <path>        the repository, when the run's saved path no longer exists
  --no-video           stills only (in <run>/stills)
  --check-only         run the storyboard and layout checks, and stop`;

export async function rerender(argv) {
  let o;
  try {
    o = parseArgs({ args: argv, strict: true, options: { run: { type: 'string' }, repo: { type: 'string' }, 'no-video': { type: 'boolean' }, 'check-only': { type: 'boolean' }, help: { type: 'boolean', short: 'h' } } }).values;
  } catch (e) { throw new UsageError(e.message); }
  if (o.help) return console.log(RENDER_USAGE);
  if (!o.run) throw new UsageError('render needs --run <slug or folder> (the runs are in ' + RUNS + ')');
  const run = fs.existsSync(expandHome(o.run)) ? expandHome(o.run) : path.join(RUNS, o.run);
  const sbFile = path.join(run, 'storyboard.json');
  if (!fs.existsSync(sbFile)) throw new UsageError(`no storyboard.json in ${run}`);
  const sb = JSON.parse(fs.readFileSync(sbFile, 'utf8'));
  const repo = o.repo ? expandHome(o.repo) : sb.repoPath;
  if (!repo || !fs.existsSync(repo)) throw new UsageError('this run does not say where its repository is; pass --repo <path>');

  sb.brief = { ...DEFAULT_BRIEF, ...sb.brief };
  const runs = loadRuns(path.join(run, 'traces'));
  const problems = validate(sb, repo, limitsFor(sb.brief), runs);
  if (!problems.length) problems.push(...await layoutCheck(prepare(sb, repo, {}, runs)));
  if (problems.length) {
    log(`${problems.length} problem(s):\n  - ` + problems.join('\n  - '));
    if (!o['check-only']) throw new Error('fix storyboard.json (or run learn-code-media again with --revise) before rendering');
    process.exitCode = 1;
    return;
  }
  log('storyboard passes all checks');
  if (o['check-only']) return;
  await finish(run, sb, repo, { video: !o['no-video'], log });
}
