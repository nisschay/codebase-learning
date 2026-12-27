import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { skillVersion } from './install.mjs';
import { execFileSync } from 'node:child_process';

export function doctor() {
  let missing = 0;
  const nodeOK = Number(process.versions.node.split('.')[0]) >= 22;
  console.log(`${nodeOK ? 'ok' : 'no'} Node.js ${process.versions.node} (22+ required)`);
  if (!nodeOK) missing++;
  for (const command of ['git', 'gh']) {
    try {
      console.log('ok ' + execFileSync(command, ['--version'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n')[0]);
    } catch {
      console.log(`${command === 'git' ? 'no' : '--'} install ${command}${command === 'gh' ? ' for GitHub PRs and reviews' : ''}`);
      if (command === 'git') missing++;
    }
  }
  for (const root of [os.homedir(), process.cwd()]) {
    for (const agent of ['.agents', '.claude']) {
      const file = path.join(root, agent, 'skills', 'learn-code', '.learn-code-managed');
      if (fs.existsSync(file) && fs.readFileSync(file, 'utf8').trim() !== skillVersion) {
        console.log(`-- Refresh the skill in ${path.dirname(file)} with learn-code install${root === os.homedir() ? '' : ' --repo .'}`);
      }
    }
  }
  if (missing) process.exitCode = 1;
}
