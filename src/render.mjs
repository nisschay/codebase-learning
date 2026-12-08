// The player (player/player.html) in a headless browser: layout checks, stills, and the video.
// Every frame is a pure function of time, so frames are screenshots piped into ffmpeg.
/* global window -- the page.evaluate callbacks run in the player page */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './paths.mjs';

async function openPlayer(data) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(pathToFileURL(path.join(ROOT, 'player', 'player.html')).href);
    // Layout is measured once in init(); with a fallback font every line wrap would be wrong.
    if (!(await page.evaluate(() => window.fontsReady()))) throw new Error('the player fonts did not load (player/fonts)');
    const total = await page.evaluate((d) => window.init(d), data);
    if (errors.length) throw new Error('player error: ' + errors.join('; '));
    return { browser, page, total, errors };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

// Problems a person would see: overflowing cards, titles too long or covered, captions too long.
export async function layoutCheck(data) {
  const { browser, page, errors } = await openPlayer(data);
  try {
    const problems = await page.evaluate(() => window.check());
    return [...problems, ...errors.map((e) => 'player error: ' + e)];
  } finally {
    await browser.close();
  }
}

// One screenshot per scene (near its end, when everything is on screen), or at the given times.
export async function stills(data, dir, times) {
  const { browser, page, total } = await openPlayer(data);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const ts = times || (() => { let s = 0; return data.scenes.map((sc) => { const t = s + sc.dur * 0.85; s += sc.dur; return t; }); })();
    for (const t of ts) {
      await page.evaluate((x) => window.renderAt(x), t);
      await page.screenshot({ path: path.join(dir, `t${t.toFixed(1).padStart(6, '0')}.png`) });
    }
    return { total, times: ts };
  } finally {
    await browser.close();
  }
}

export async function renderVideo(data, narrationDir, out, { fps = 30, log = console.log } = {}) {
  const { browser, page, total, errors } = await openPlayer(data);
  try {
    const hasAudio = narrationDir && data.scenes.every((sc) => fs.existsSync(path.join(narrationDir, `${sc.id}.wav`)));
    const audioIn = [], filters = [];
    let start = 0;
    if (hasAudio) data.scenes.forEach((sc, k) => {
      audioIn.push('-i', path.join(narrationDir, `${sc.id}.wav`));
      const ms = Math.round((start + sc.lead) * 1000);
      filters.push(`[${k + 1}:a]adelay=${ms}|${ms}[a${k}]`);
      start += sc.dur;
    });
    const tmp = out + '.part.mp4';
    const args = ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', ...audioIn];
    if (hasAudio) args.push('-filter_complex', `${filters.join(';')};${data.scenes.map((_, k) => `[a${k}]`).join('')}amix=inputs=${data.scenes.length}:normalize=0,apad[aout]`, '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '160k', '-shortest');
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '18', '-preset', 'medium', '-movflags', '+faststart', tmp);
    fs.mkdirSync(path.dirname(out), { recursive: true });
    const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'ignore', 'inherit'] });
    // ffmpeg can die at any frame (a full disk, a bad encoder): every write and wait must notice, not crash the process.
    const done = new Promise((resolve, reject) => {
      ff.on('error', (e) => reject(new Error('could not run ffmpeg: ' + e.message)));
      ff.stdin.on('error', () => {}); // EPIPE after an early exit; the exit code below carries the failure
      ff.on('close', (c) => (c === 0 ? resolve() : reject(new Error('ffmpeg exited ' + c))));
    });
    const failed = done.then(() => { throw new Error('ffmpeg exited before the last frame'); });
    failed.catch(() => {});
    try {
      const frames = Math.ceil(total * fps);
      for (let f = 0; f < frames; f++) {
        await page.evaluate((x) => window.renderAt(x), f / fps);
        const buf = await page.screenshot({ type: 'jpeg', quality: 92 });
        if (!ff.stdin.write(buf)) await Promise.race([new Promise((r) => ff.stdin.once('drain', r)), failed]);
        if (f % (fps * 15) === 0) log(`  frame ${f}/${frames}`);
      }
      ff.stdin.end();
      await done;
      if (errors.length) throw new Error('player error: ' + errors.join('; '));
    } catch (e) {
      ff.kill('SIGKILL');
      fs.rmSync(tmp, { force: true });
      throw e;
    }
    // Written under a temporary name, so a half-made video never replaces a good one.
    fs.renameSync(tmp, out);
    return { total, hasAudio };
  } finally {
    await browser.close();
  }
}
