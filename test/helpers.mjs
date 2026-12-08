// A throwaway git repo and a small valid storyboard about it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export function tempRepo(files) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'learn-code-test-'));
  const git = (...a) => execFileSync('git', ['-C', dir, ...a], { encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'main');
  const commits = [];
  for (const [i, set] of (Array.isArray(files) ? files : [files]).entries()) {
    for (const [f, text] of Object.entries(set)) {
      fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true });
      if (text === null) fs.rmSync(path.join(dir, f)); else fs.writeFileSync(path.join(dir, f), text);
    }
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', `commit ${i}`);
    commits.push(git('rev-parse', 'HEAD'));
  }
  return { dir, commits, git, cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

export const SERVICE = Array.from({ length: 30 }, (_, i) => (i === 0 ? 'def send(chat_id, text):' : `    step_${i} = handle(chat_id, ${i})`)).join('\n') + '\n';

export function storyboard(commit, { title = 'How a message is sent' } = {}) {
  return {
    repo: 'example/app', commit, title, question: 'How is a message sent?',
    stations: [{ id: 'send', label: 'Send' }, { id: 'store', label: 'Store' }],
    scenes: [
      { id: 'intro', station: null, title: 'Sending a message', code: [], visual: { kind: 'title' },
        say: 'This is a short tour of how one chat message travels from the request handler to storage, step by step.' },
      { id: 'send', station: 'send', title: 'The send function', code: [{ file: 'app/service.py', start: 1, end: 6 }],
        visual: { kind: 'steps', items: [{ label: 'Take the chat id', note: 'from the request', cue: 'takes the chat' }, { label: 'Handle each step', note: 'in order', cue: 'each step' }] },
        say: 'The send function takes the chat ID and the text. It then runs each step in order, passing the chat along every time.' },
      { id: 'outro', station: null, title: 'What to remember', code: [], visual: { kind: 'summary', items: [{ label: 'One function sends', note: 'app/service.py', cue: 'one function' }, { label: 'Steps run in order', note: 'no retries', cue: 'in order' }] },
        say: 'To sum up, one function does the sending, and its steps always run in order, with no retries along the way.' },
    ],
  };
}
