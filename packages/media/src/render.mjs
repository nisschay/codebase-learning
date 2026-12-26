// The player (player/player.html) in a headless browser: layout checks, stills, and the video.
// Every frame is a pure function of time, so frames are screenshots piped into ffmpeg.
/* global window -- the page.evaluate callbacks run in the player page */
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './paths.mjs';

// The explainer player by default; motion videos use motion/motion.html, which also needs KaTeX for math.
const KATEX = ['katex/dist/katex.min.css', 'katex/dist/katex.min.js'].map((f) => import.meta.resolve(f));

async function openPlayer(data, { page: file = 'player/player.html' } = {}) {
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    // Frames never depend on the network: anything that is not a local file is refused.
    await page.route(/^(?!file:)/, (route) => route.abort());
    await page.goto(pathToFileURL(path.join(ROOT, file)).href);
    if (file.startsWith('motion/')) {
      await page.addStyleTag({ url: KATEX[0] });
      await page.addScriptTag({ url: KATEX[1] });
    }
    // Layout is measured once in init(); with a fallback font every line wrap would be wrong.
    if (!(await page.evaluate(() => window.fontsReady()))) throw new Error('the player fonts did not load (player/fonts)');
    const total = await page.evaluate((d) => window.init(d), data);
    if (!(await page.evaluate(() => !window.imagesReady || window.imagesReady()))) throw new Error('a clip frame did not load');
    if (errors.length) throw new Error('player error: ' + errors.join('; '));
    return { browser, page, total, errors };
  } catch (e) {
    await browser.close();
    throw e;
  }
}

// Problems a person would see: overflowing cards, titles too long or covered, captions too long.
export async function layoutCheck(data, opts) {
  const { browser, page, errors } = await openPlayer(data, opts);
  try {
    const problems = await page.evaluate(() => window.check());
    return [...problems, ...errors.map((e) => 'player error: ' + e)];
  } finally {
    await browser.close();
  }
}

// One screenshot per scene (near its end, when everything is on screen), or at the given times.
export async function stills(data, dir, times, opts) {
  const { browser, page, total } = await openPlayer(data, opts);
  try {
    fs.mkdirSync(dir, { recursive: true });
    const ts = times || (() => { let s = 0; return data.scenes.map((sc) => { const t = s + sc.dur - 0.05; s += sc.dur; return t; }); })();
    for (const t of ts) {
      await page.evaluate((x) => window.renderAt(x), t);
      await page.screenshot({ path: path.join(dir, `t${t.toFixed(1).padStart(6, '0')}.png`) });
    }
    return { total, times: ts };
  } finally {
    await browser.close();
  }
}

// Narration is one clip per scene, each starting `lead` seconds into its scene. An explainer has a clip for every
// scene or none; a motion video may voice only some scenes. `music` is an optional bed under everything.
export async function renderVideo(data, narrationDir, out, { fps = 30, log = console.log, page: file, music } = {}) {
  const { browser, page, total, errors } = await openPlayer(data, { page: file });
  try {
    const clips = [];
    let start = 0;
    for (const sc of data.scenes) {
      const wav = narrationDir && path.join(narrationDir, `${sc.id}.wav`);
      if (wav && fs.existsSync(wav)) clips.push({ wav, at: start + sc.lead });
      start += sc.dur;
    }
    const voiced = file ? clips : clips.length === data.scenes.length ? clips : [];
    const audioIn = [], filters = [], mixIn = [];
    voiced.forEach((c, k) => {
      audioIn.push('-i', c.wav);
      const ms = Math.round(c.at * 1000);
      filters.push(`[${k + 1}:a]adelay=${ms}|${ms}[a${k}]`);
      mixIn.push(`[a${k}]`);
    });
    if (music) {
      const k = voiced.length + 1, fade = Math.min(2, total / 4);
      audioIn.push('-stream_loop', '-1', '-i', music.file);
      filters.push(`[${k}:a]atrim=${music.start.toFixed(3)}:${(music.start + total).toFixed(3)},asetpts=PTS-STARTPTS,volume=${voiced.length ? 0.22 : 0.8},afade=t=in:d=0.3,afade=t=out:st=${(total - fade).toFixed(3)}:d=${fade.toFixed(3)}[m]`);
      mixIn.push('[m]');
    }
    const hasAudio = mixIn.length > 0;
    const tmp = out + '.part.mp4';
    const args = ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-i', '-', ...audioIn];
    if (hasAudio) args.push('-filter_complex', `${filters.join(';')};${mixIn.join('')}amix=inputs=${mixIn.length}:normalize=0,apad[aout]`, '-map', '0:v', '-map', '[aout]', '-c:a', 'aac', '-b:a', '160k', '-shortest');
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
