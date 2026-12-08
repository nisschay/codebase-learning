// Practice: an interactive Claude Code session in a scratch git copy of the code, running the codebase-tutor skill.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, CACHE } from './paths.mjs';
import { DEPTHS, AUDIENCES } from './learning.mjs';

export const PRACTICE = {
  socratic: { label: 'Socratic tutor', hint: 'A short diagnostic, then one question at a time on the real code, a skill map with levels 0 to 5, and a final assessment.' },
  'teach-back': { label: 'Teach it back', hint: 'You explain the flow in your own words; the tutor checks it against the code and points at the first gap.' },
  predict: { label: 'Predict the behaviour', hint: 'Real snippets and concrete situations; you predict what happens, then you verify it together in the code or a test.' },
  trace: { label: 'Bug hunt', hint: 'A realistic bug report or log line; you work out where to look and narrow it down to the line that explains it.' },
  oncall: { label: 'On-call drill', hint: 'An alert or a user complaint lands; you decide where to look, what to check and how to mitigate, and the tutor shows what the code really does.' },
  exercise: { label: 'Learn by doing', hint: 'A small real change in a scratch copy of the code, with TODO(human) spots for you to write; reviewed and tested.' },
  review: { label: 'Spaced review', hint: 'Re-tests what you learned in an earlier session on this topic, so it sticks.' },
};

// A scratch copy with its own git history, so exercises can change files and show a diff without touching the real repo.
function scratchCopy(repo, commit, slug) {
  // Keyed by the commit too, so a tutor is never started on another version of the code.
  const work = path.join(CACHE, 'practice', `${slug}-${commit.slice(0, 10)}`);
  if (!fs.existsSync(path.join(work, '.git'))) {
    fs.rmSync(work, { recursive: true, force: true });
    fs.mkdirSync(work, { recursive: true });
    const tar = execFileSync('git', ['-C', repo, 'archive', commit], { maxBuffer: 1 << 30 });
    execFileSync('tar', ['-x', '-C', work], { input: tar });
    const g = (...a) => execFileSync('git', ['-C', work, ...a], { stdio: 'ignore' });
    g('init', '-q');
    g('add', '-A');
    g('-c', 'user.name=tutor', '-c', 'user.email=tutor@localhost', 'commit', '-qm', `snapshot ${commit.slice(0, 8)}`);
  }
  return work;
}

export function startTutor({ repo, repoName, ref, commit, slug, run, question, practiceMode, brief, storyboard, model, log }) {
  const work = scratchCopy(repo, commit, slug);
  const stateFile = path.join(run, 'tutor-state.md');
  const skill = fs.readFileSync(path.join(ROOT, 'skills', 'codebase-tutor', 'SKILL.md'), 'utf8').replace(/^---[\s\S]*?---\n/, '');
  const video = storyboard?.scenes ? '\n\n## What the video showed\n' + storyboard.scenes.map((s) => `- ${s.title}: ${s.say}${s.reveal ? ' ' + s.reveal : ''}${s.code.length ? ` (${s.code.map((c) => `${c.file}:${c.start}-${c.end}`).join(', ')})` : ''}`).join('\n') : '';
  const saved = fs.existsSync(stateFile) ? '\n\n## Saved state from an earlier session\n' + fs.readFileSync(stateFile, 'utf8') : '';
  const lines = [
    `- Codebase: ${repoName} at ${ref} (commit ${commit.slice(0, 8)}); the working directory is a scratch copy you may change.`,
    `- Question: ${question}`,
    `- Starting mode: ${practiceMode}`,
    `- Target level: ${{ glance: 3, standard: 4, deep: 5 }[brief.depth]} (depth: ${DEPTHS[brief.depth].label})`,
    `- Learner: ${AUDIENCES[brief.audience].guide}`,
    brief.focus.length ? `- Focus on: ${brief.focus.join(', ')}` : '',
    brief.known ? `- Already knows: ${brief.known}` : '',
    brief.skip ? `- Leave out: ${brief.skip}` : '',
    `- State file: ${stateFile}`,
  ].filter(Boolean);
  const system = skill + '\n\n# This session\n\n' + lines.join('\n') + video + saved;
  log(`starting the tutor (${PRACTICE[practiceMode].label}) in ${work}`);
  const r = spawnSync('claude', ['--model', model, '--append-system-prompt', system, '--add-dir', run, '-n', `tutor: ${question.slice(0, 40)}`,
    saved ? 'Resume from the saved state and begin.' : 'Start the session.'], { cwd: work, stdio: 'inherit' });
  if (r.error) throw new Error(`could not start claude (${r.error.message})`);
}
