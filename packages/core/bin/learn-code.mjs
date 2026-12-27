#!/usr/bin/env node
// learn-code: one entry point for learning a codebase.
//   Tools for a teaching agent (git, the repo's own commands and a scratch copy; no model calls, no language
//   knowledge: the agent reads the code): map, why, trace, who, areas, drill, progress; and feedback, where misses are written down.
//   Videos and reading pages live in the separate learn-code-media package.
import { UsageError } from '../src/errors.mjs';
import { COMMANDS } from '../src/commands.mjs';

const help = `learn-code <command>

Tools for a teaching agent (git, the repo's own commands and a scratch copy; any language; each prints markdown):
  contribute  verify a local repair against a reproduction and a separate regression check
  curriculum [principle]  list engineering topics or choose a prediction, experiment and follow-up
  artifact  prepare or publish a lesson or video report in a GitHub PR Artifacts tab
  review    show the captured diff or use --predict for changed paths only
  practice  list, inspect or start a verified public bug exercise
  walkthrough  start, revisit, check changes or export a lesson across pinned repositories
  map       what is in the repo, the team's guides, the build and CI files, the files that change most, who knows what
  why       learn-code why <file>:<line>[-<end>]   the commits, PRs, reviews, issues and people behind some lines
  trace     learn-code trace "<command>" [--working | --staged | --ref <sha>] --probe '<file>:<line>=<code>' [--edit ...] [--baseline]
            your lines added to a scratch copy, the repo's command run there: real values, real failures
  who       learn-code who <file>:<lines> | <folder>/   who to ask about some code
  areas     learn-code areas [--focus <id> | set <file> | rate --know <ids> --fuzzy <ids>]   the repo's areas and what the learner knows
  drill     learn-code drill plant "<test command>" --bug ... --bug ...   a bug hidden in a copy of the code to find and fix
            learn-code drill replay "<command>" --fix <sha> --test-file <path>   practise a past fix
  progress  learn-code progress [diagnose | assess | revisit | note "<takeaway>" | add ...]   personal notes, self-ratings, scores and drills

When one of them is wrong or leaves something out:
  feedback  learn-code feedback add --command <name> --note "..."   recorded locally, read by whoever improves learn-code

Setup:
  install   learn-code install --personal   (skill only) | --repo <path> | --global
  doctor    check Node.js, git and GitHub CLI

Videos and reading pages: install the separate learn-code-media package and run learn-code-media --help.

Run learn-code <command> --help for its options.`;

const [first, ...rest] = process.argv.slice(2);
try {
  if (!first || first === '--help' || first === '-h' || first === 'help') console.log(help);
  else if (COMMANDS[first]) await COMMANDS[first](rest);
  else throw new UsageError(['learn', 'render'].includes(first) || first.startsWith('-')
    ? 'videos and reading pages moved to learn-code-media; run learn-code-media --help'
    : `unknown command: ${first}`);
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
