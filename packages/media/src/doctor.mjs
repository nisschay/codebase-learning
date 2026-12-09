// `learn-code-media doctor`: what is installed, what is missing, and how to get it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, HOME } from './paths.mjs';

const version = (cmd, args = ['--version']) => {
  try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).split('\n')[0].replace(/\s+Copyright.*$/, '').trim(); } catch { return null; }
};

export async function doctor() {
  const checks = [
    { name: 'node 22+', need: 'all', got: process.versions.node, ok: +process.versions.node.split('.')[0] >= 22, fix: 'install Node.js 22 or newer' },
    { name: 'git', need: 'all', got: version('git'), fix: 'install git' },
    { name: 'claude', need: 'all', got: version('claude'), fix: 'install Claude Code and log in: https://claude.com/claude-code' },
    { name: 'ffmpeg', need: 'video', got: version('ffmpeg', ['-version']), fix: 'brew install ffmpeg' },
    { name: 'ffprobe', need: 'video', got: version('ffprobe', ['-version']), fix: 'comes with ffmpeg' },
    { name: 'uv', need: 'voice', got: version('uvx'), fix: 'brew install uv (the voice runs through uvx)' },
    { name: 'Apple Silicon', need: 'voice', got: process.platform === 'darwin' && process.arch === 'arm64' ? 'yes' : null, fix: 'the Kokoro voice runs on MLX, which needs an Apple Silicon Mac' },
    { name: 'gh', need: '--pr only', got: version('gh'), optional: true, fix: 'brew install gh && gh auth login' },
  ];
  try {
    const { chromium } = await import('playwright');
    const exe = chromium.executablePath();
    checks.push({ name: 'browser', need: 'video', got: fs.existsSync(exe) ? (exe.match(/chromium[-_a-z]*\d+/i) || ['installed'])[0] : null, fix: 'npx playwright install chromium' });
  } catch {
    checks.push({ name: 'browser', need: 'video', got: null, fix: 'npm install (in ' + ROOT + ')' });
  }
  const fonts = ['Archivo.woff2', 'IBMPlexSans.woff2', 'JetBrainsMono.woff2', 'JetBrainsMono-Italic.woff2'].every((f) => fs.existsSync(path.join(ROOT, 'player', 'fonts', f)));
  checks.push({ name: 'player fonts', need: 'video', got: fonts ? 'bundled' : null, fix: 'restore player/fonts from git' });

  let bad = 0;
  for (const c of checks) {
    const ok = c.ok ?? Boolean(c.got);
    if (!ok && !c.optional) bad++;
    const mark = ok ? '\x1b[32mok\x1b[0m  ' : c.optional ? '\x1b[33m--\x1b[0m  ' : '\x1b[31mno\x1b[0m  ';
    console.log(`${mark}${c.name.padEnd(14)} ${`(${c.need})`.padEnd(12)} ${ok ? c.got : c.fix}`);
  }
  console.log(`\nruns and caches: ${HOME}`);
  if (bad) { console.log(`${bad} required tool(s) missing.`); process.exitCode = 1; }
}
