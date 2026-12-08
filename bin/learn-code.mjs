#!/usr/bin/env node
// learn-code: one entry point for learning a codebase.
//   Videos and the tutor (headless Claude): learn (the default command), render, plus install and doctor.
//   Tools for a teaching agent (git, the repo's own commands and a scratch copy; no model calls, no language
//   knowledge: the agent reads the code): map, why, trace, bank, progress, who, areas, drill; and feedback, where misses are written down.
import { UsageError } from '../src/errors.mjs';

const lazy = (file, fn) => async (argv) => (await import(file))[fn](argv);
const COMMANDS = {
  learn: lazy('../src/learn.mjs', 'learn'),
  render: lazy('../src/rerender.mjs', 'rerender'),
  install: lazy('../src/install.mjs', 'install'),
  doctor: lazy('../src/doctor.mjs', 'doctor'),
  map: lazy('../src/evidence/map.mjs', 'mapCommand'),
  why: lazy('../src/evidence/why.mjs', 'whyCommand'),
  bank: lazy('../src/evidence/bank.mjs', 'bankCommand'),
  progress: lazy('../src/evidence/progress.mjs', 'progressCommand'),
  trace: lazy('../src/evidence/trace.mjs', 'traceCommand'),
  who: lazy('../src/evidence/who.mjs', 'whoCommand'),
  drill: lazy('../src/evidence/drill.mjs', 'drillCommand'),
  areas: lazy('../src/evidence/areas.mjs', 'areasCommand'),
  feedback: lazy('../src/feedback.mjs', 'feedbackCommand'),
};

const help = `learn-code <command>
  learn     (default) a narrated video of real code, an interactive tutor, or both; --mode read for a reading page
  render    re-render a saved run without asking Claude:  learn-code render --run <slug or folder>
  install   add the learning skill and the AGENTS.md / CLAUDE.md snippet:  learn-code install --repo <path> | --global
  doctor    check git, claude, ffmpeg, uv, the browser and the voice

Tools for a teaching agent (git, the repo's own commands and a scratch copy; any language; each prints markdown):
  map       what is in the repo, the team's guides, the build and CI files, the files that change most, who knows what
  why       learn-code why <file>:<line>[-<end>]   the commits, PRs, reviews, issues and people behind some lines
  trace     learn-code trace "<command>" --probe '<file>:<line>=<code>' [--edit ...] [--baseline]
            your lines added to a scratch copy, the repo's command run there: real values, real failures
  bank      learn-code bank add|list|show|due|record|check   shared questions pinned to lines, each with a check
  areas     learn-code areas [set <file> | rate]   the repo's areas, and a page where the learner marks what they know
  drill     learn-code drill plant "<test command>" --bug ... --bug ...   a bug hidden in a copy of the code to find and fix
  progress  learn-code progress [add ...]   this learner's calibration (confidence against score) and reviews
  who       learn-code who <file>:<lines> | <folder>/   who to ask about some code; who ask / asks: questions saved for them

When one of them is wrong or leaves something out:
  feedback  learn-code feedback add --command <name> --note "..."   recorded locally, read by whoever improves learn-code

Run learn-code <command> --help for its options.`;

const [first, ...rest] = process.argv.slice(2);
try {
  if (first === '--help' || first === '-h' || first === 'help') console.log(help + '\n\n' + (await import('../src/learn.mjs')).usage);
  else if (COMMANDS[first]) await COMMANDS[first](rest);
  else await COMMANDS.learn(process.argv.slice(2));
} catch (e) {
  if (e instanceof UsageError || e.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || e.code === 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL') {
    console.error(`learn-code: ${e.message}\nRun learn-code ${COMMANDS[first] ? first + ' ' : ''}--help for the options.`);
    process.exit(2);
  }
  // Ctrl-C inside a question is a normal way out, not an error.
  if (e.name === 'ExitPromptError') process.exit(130);
  console.error('learn-code: ' + (e.stack || e.message));
  process.exit(1);
}
