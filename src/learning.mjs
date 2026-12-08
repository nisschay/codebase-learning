// What the viewer can choose before a video is made: how to learn, how deep, who is watching, and so on.
// Each choice carries the guidance that goes into Claude's prompt and the limits the checks enforce.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './paths.mjs';

export const STYLES = {
  tour: {
    label: 'Guided tour',
    hint: 'Follow one request or piece of data stop by stop through the code.',
    guide: 'Trace one path end to end in the order it really runs. Each stop says what happens there and what it hands to the next stop.',
  },
  bigpicture: {
    label: 'Big picture first',
    hint: 'The map of the parts and how they connect, then zoom into the parts that matter most.',
    guide: 'Open with the parts of the system involved and how they connect (stations are the parts, not a single request path). Then zoom in on the two or three parts that carry the answer, from the outside in. Close by putting the zoomed-in detail back on the map.',
  },
  example: {
    label: 'Worked example',
    hint: 'One real input followed all the way through, with the values a real run printed at each step.',
    guide: 'Pick one concrete input that a real test already feeds this code, and name it in the intro. Run that test with probes at the stops that matter, and at each of those stops show what was printed with a `values` visual: real values, never invented ones. To show the data change, show the same probe again at a later print. Probe several stops in one run when you can.',
    runs: true, needs: { values: 2 }, look: 'example',
  },
  socratic: {
    label: 'Socratic',
    hint: 'Each stop opens with a question for you to think about, then a pause, then the code answers it.',
    guide: 'Most middle scenes are pairs: first a `question` scene that asks what the code must do next or why (with a short think pause), then a scene that answers it with the code. Questions should be ones a thoughtful newcomer could reason about, not trivia.',
  },
  why: {
    label: 'Why it is built this way',
    hint: 'The design decisions, the simpler alternatives, and what would break without them.',
    guide: 'For each important piece, say the problem it solves, the simpler thing someone might have written, and what goes wrong with that simpler thing. Use `compare` visuals (naive version vs what the code does) where they fit. Only claim a reason when the code, a comment, or a test shows it; otherwise say it is likely.',
  },
  failure: {
    label: 'What can go wrong',
    hint: 'Failure paths first: retries, timeouts, disconnects, races, bad input, and how the code handles each.',
    guide: 'Briefly show the happy path, then spend most of the video on how it fails: retries, duplicate requests, timeouts, disconnects, concurrent workers, bad input, third-party errors. For each, show the code that handles it and what the user would see.',
  },
  breaks: {
    label: 'What breaks without it',
    hint: 'Delete the important lines one at a time, run the tests, and see what fails and what nothing protects.',
    guide: 'Show briefly what the code does. Then pick the 2 to 4 lines or blocks that look most important (guards, checks, cleanup, retries, ordering) and for each: what it is for, then a `verdict` scene from a real run with those lines deleted and the tests run as committed and without them. A run where nothing fails is a finding, not a failure: say the lines are unprotected and what a test for them would check. Give each verdict a `guard`, the short name of the lines it deletes, for the scoreboard. Close with what is protected and what is not.',
    runs: true, needs: { verdict: 2 }, look: 'breaks',
  },
  rebuild: {
    label: 'Build it up from scratch',
    hint: 'Start from the simplest version that could work and add each piece the real code has, one problem at a time.',
    guide: 'Start from the naive version in a sentence or two. Each following scene adds one piece of the real code and names the problem that piece solves, so the real design is reached step by step. `compare` visuals work well for before/after.',
  },
  recall: {
    label: 'Learn and test',
    hint: 'Short chunks, each ending with a quick quiz question you answer before the reveal.',
    guide: 'Teach in short chunks. After every two or three teaching scenes, add a `question` scene that quizzes what was just taught, with 3 choices and one correct answer, then reveals and explains it. Questions test understanding (what happens if, why), not recall of names.',
  },
};

export const DEPTHS = {
  glance: { label: 'Quick look', hint: 'About 2 minutes. The shape of the answer, little code.', scenes: [5, 7], words: [18, 45], codeLines: 8, minutes: '2' },
  standard: { label: 'Walkthrough', hint: 'About 5 minutes. Every important step, with the code that does it.', scenes: [9, 13], words: [25, 65], codeLines: 14, minutes: '4 to 6' },
  deep: { label: 'Deep dive', hint: 'About 10 to 12 minutes in chapters. Edge cases, config, data model, and tests.', scenes: [16, 26], words: [30, 80], codeLines: 14, minutes: '10 to 12', chapters: [3, 5] },
};

export const AUDIENCES = {
  'new-eng': { label: 'An engineer new to this codebase', guide: 'Assume a working engineer who knows the language and framework but has never seen this codebase.' },
  'new-stack': { label: 'An engineer new to this stack', guide: 'Assume a working engineer who does not know this language or framework yet. When the code relies on an idiom of the stack (async tasks, ORM sessions, decorators, dependency injection), explain it in one plain sentence the first time.' },
  senior: { label: 'A senior engineer or reviewer', guide: 'Assume a senior engineer. Skip basics, move fast, and spend the time on design choices, invariants, risks, and anything surprising.' },
  consumer: { label: 'Someone who uses this code, not works on it (an app team, an API customer)', guide: 'Assume an engineer who calls this service or library but does not work on it, such as a client app team or an API customer. Explain behaviour they can observe: endpoints, request and response fields, events, errors, limits and timing. Show code only where it defines that contract (routes, schemas, serializers, public functions), and say exactly what a caller must do.' },
  'non-eng': { label: 'Not an engineer (product, design, support)', guide: 'Assume someone who does not read code. Explain what the system does and what the user experiences, in product terms. Show at most a few lines of code, only when they are self-explanatory; most scenes have no code and use `aside` instead.' },
};

export const FOCUS = ['Request flow', 'Data and storage', 'Failure handling', 'Concurrency', 'External services and AI', 'Money and billing', 'Performance', 'Security and auth', 'Config and feature flags', 'Tests'];

export const PACES = { relaxed: { label: 'Relaxed', speed: 0.92 }, normal: { label: 'Normal', speed: 1.0 }, brisk: { label: 'Brisk', speed: 1.1 } };

export const DEFAULT_BRIEF = { style: 'tour', depth: 'standard', audience: 'new-eng', focus: [], known: '', skip: '', quiz: false, pace: 'normal' };

// The storyboard schema, with limits that depend on the depth chosen.
export function schemaFor(brief) {
  const d = DEPTHS[brief.depth];
  const s = JSON.parse(fs.readFileSync(path.join(ROOT, 'schema', 'storyboard.schema.json'), 'utf8'));
  const scenes = s.properties.scenes;
  scenes.minItems = d.scenes[0];
  scenes.maxItems = d.scenes[1] + (brief.quiz ? 3 : 0);
  scenes.items.properties.say.description = `Spoken narration, ${d.words[0]} to ${d.words[1]} words`;
  return JSON.stringify(s);
}

export function limitsFor(brief) {
  const d = DEPTHS[brief.depth];
  return { words: [Math.round(d.words[0] * 0.7), Math.round(d.words[1] * 1.15)], codeLines: d.codeLines + 2, codeOptional: brief.audience === 'non-eng', needs: STYLES[brief.style].needs || {} };
}

// The research prompt: the fixed rules in prompts/research.md plus everything the viewer chose.
export function researchPrompt(brief, ctx) {
  const d = DEPTHS[brief.depth], st = STYLES[brief.style];
  const lines = [
    `- Learning style: **${st.label}**. ${st.guide}`,
    `- Depth: **${d.label}**, about ${d.minutes} minutes: ${d.scenes[0]} to ${d.scenes[1]} scenes, narration ${d.words[0]} to ${d.words[1]} words per scene, at most ${d.codeLines} lines of code per scene.` +
      (d.chapters ? ` Split the middle into ${d.chapters[0]} to ${d.chapters[1]} chapters: every middle scene has a \`chapter\` name, and each chapter opens with a \`chapter\` scene.` : ' No chapters.'),
    `- Audience: ${AUDIENCES[brief.audience].guide}`,
  ];
  if (brief.focus.length) lines.push(`- Spend most of the time on: ${brief.focus.join(', ')}.`);
  if (brief.known) lines.push(`- The viewer already knows: ${brief.known}. Don't explain that again; build on it.`);
  if (brief.skip) lines.push(`- Leave out: ${brief.skip}.`);
  if (brief.quiz && brief.style !== 'recall') lines.push('- Before the outro, add 2 or 3 `question` scenes that quiz the key ideas, each with 3 choices and one correct answer.');
  let template = fs.readFileSync(path.join(ROOT, 'prompts', 'research.md'), 'utf8');
  if (st.runs && !ctx.source) template = template.replace('## Code ranges', fs.readFileSync(path.join(ROOT, 'prompts', 'real-runs.md'), 'utf8') + '\n## Code ranges');
  if (ctx.source) {
    // Same rules for how the video looks; the opening and the code-range rules depend on what the video is about.
    const read = (f) => fs.readFileSync(path.join(ROOT, 'prompts', f), 'utf8');
    template = read(ctx.source.intro) + '\n' + template.slice(template.indexOf('## What the viewer asked for'));
    template = template.slice(0, template.indexOf('## Code ranges')) + read('source-code.md') + template.slice(template.indexOf('## Narration'));
    for (const [k, v] of Object.entries(ctx.source.vars || {})) template = template.replaceAll(`{{${k}}}`, v);
    lines[0] = `- Learning style: **${ctx.source.style}**. Follow the order in the opening section; within it, use the visuals that fit (compare for before and after, flow for a runtime path, status for state changes, steps or table for a timeline).`;
  }
  return template
    .replaceAll('{{question}}', ctx.question).replaceAll('{{repo}}', ctx.repo).replaceAll('{{ref}}', ctx.ref).replaceAll('{{commit}}', ctx.commit.slice(0, 8))
    .replace('{{brief}}', lines.join('\n'))
    .replaceAll('{{scenes}}', `${d.scenes[0]} to ${d.scenes[1]}${brief.quiz && brief.style !== 'recall' ? ' (plus the quiz)' : ''}`)
    .replaceAll('{{words}}', `${d.words[0]} to ${d.words[1]}`)
    .replaceAll('{{codeLines}}', String(d.codeLines));
}
