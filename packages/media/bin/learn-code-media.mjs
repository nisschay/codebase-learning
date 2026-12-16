#!/usr/bin/env node
import { UsageError } from 'learn-code/errors';

const [first, ...rest] = process.argv.slice(2);
try {
  if (['--help', '-h', 'help'].includes(first)) {
    console.log((await import('../src/learn.mjs')).usage);
    console.log('\nlearn-code-media render --run <slug>  re-render a saved video\nlearn-code-media motion <spec.json>  a launch reel, a concept animation or custom scenes (motion --help)\nlearn-code-media doctor             check the media tools');
  } else if (first === 'render') await (await import('../src/rerender.mjs')).rerender(rest);
  else if (first === 'motion') await (await import('../src/motion.mjs')).motion(rest);
  else if (first === 'doctor') await (await import('../src/doctor.mjs')).doctor();
  else await (await import('../src/learn.mjs')).learn(first === 'learn' ? rest : process.argv.slice(2));
} catch (e) {
  if (e instanceof UsageError || e.code === 'ERR_PARSE_ARGS_UNKNOWN_OPTION' || e.code === 'ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL') {
    console.error(`learn-code-media: ${e.message}\nRun learn-code-media --help for the options.`);
    process.exit(2);
  }
  if (e.name === 'ExitPromptError') process.exit(130);
  console.error('learn-code-media: ' + (e.stack || e.message));
  process.exit(1);
}
