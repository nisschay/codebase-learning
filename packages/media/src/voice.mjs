// The narrator: Kokoro running locally on Apple Silicon through mlx-audio (no API key). Clips are cached by their text.
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { THINK } from './storyboard.mjs';
import { speakable } from './text.mjs';

const VOICE = { model: 'mlx-community/Kokoro-82M-bf16', voice: 'af_heart', lang: 'a' };
// torch 2.16 removed torch.jit.script, which spaCy's curated-transformers (pulled in by misaki) still calls at import.
const UVX = ['--python', '3.12', '--from', 'mlx-audio[tts]', '--with', 'misaki[en]', '--with', 'torch<2.16'];
const OFFLINE = { ...process.env, UV_OFFLINE: '1', HF_HUB_OFFLINE: '1' };
const probe = (f) => +execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f], { encoding: 'utf8' }).trim();

function speak(text, speed, cacheDir) {
  const key = crypto.createHash('sha256').update(JSON.stringify([VOICE, speed, text])).digest('hex').slice(0, 16);
  const cached = path.join(cacheDir, key + '.wav');
  if (fs.existsSync(cached)) return cached;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kokoro-'));
  try {
    const run = (env) => execFileSync('uvx', [...UVX, 'mlx_audio.tts.generate', '--model', VOICE.model, '--voice', VOICE.voice, '--lang_code', VOICE.lang,
      '--speed', String(speed), '--text', text, '--file_prefix', 'clip', '--join_audio'], { cwd: tmp, env, stdio: ['ignore', 'ignore', 'pipe'] });
    // Offline first (fast, no network); the very first run has to download the model.
    try { run(OFFLINE); } catch { run(process.env); }
    const raw = fs.readdirSync(tmp).find((f) => f.endsWith('.wav'));
    if (!raw) throw new Error('Kokoro wrote no audio for: ' + text.slice(0, 60));
    execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', path.join(tmp, raw), '-af', 'loudnorm=I=-18:TP=-2:LRA=7', '-ar', '48000', '-ac', '1', '-c:a', 'pcm_s16le', cached + '.part.wav']);
    fs.renameSync(cached + '.part.wav', cached);
    return cached;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// One clip per scene. A question scene is the question, THINK seconds of silence, then the reveal.
export function narrate(sb, outDir, cacheDir, speed = 1, log = console.log) {
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(cacheDir, { recursive: true });
  const durations = {};
  for (const sc of sb.scenes) {
    const out = path.join(outDir, sc.id + '.wav');
    const a = speak(speakable(sc.say, sb.pronounce || []), speed, cacheDir);
    if (!sc.reveal) {
      fs.copyFileSync(a, out);
      durations[sc.id] = probe(out);
    } else {
      const b = speak(speakable(sc.reveal, sb.pronounce || []), speed, cacheDir), sayEnd = probe(a);
      execFileSync('ffmpeg', ['-nostdin', '-v', 'error', '-y', '-i', a, '-f', 'lavfi', '-t', String(THINK), '-i', 'anullsrc=r=48000:cl=mono', '-i', b,
        '-filter_complex', '[0:a][1:a][2:a]concat=n=3:v=0:a=1[o]', '-map', '[o]', '-c:a', 'pcm_s16le', out]);
      durations[sc.id] = { audio: probe(out), sayEnd, revealAt: sayEnd + THINK };
    }
    const d = durations[sc.id];
    log(`  ${sc.id}: ${(typeof d === 'number' ? d : d.audio).toFixed(2)} s`);
  }
  fs.writeFileSync(path.join(outDir, 'durations.json'), JSON.stringify(durations, null, 2));
  return durations;
}

// Words the voice's dictionary doesn't know, so it would have to guess how to say them.
// Returns [] when the dictionary can't be loaded; this check only ever adds respellings.
export function unknownWords(sb) {
  const texts = sb.scenes.flatMap((s) => [s.say, s.reveal].filter(Boolean)).map((t) => speakable(t, sb.pronounce || []));
  const py = [
    'import json, sys',
    'from misaki import en',
    'g = en.G2P(trf=False, british=False)',
    'out = set()',
    'for t in json.load(sys.stdin):',
    '    for tok in g(t)[1]:',
    '        if tok.phonemes is None or "\\u2753" in (tok.phonemes or ""): out.add(tok.text)',
    'print(json.dumps(sorted(out)))',
  ].join('\n');
  try {
    const r = execFileSync('uvx', [...UVX, 'python', '-I', '-c', py], { input: JSON.stringify(texts), encoding: 'utf8', env: OFFLINE, stdio: ['pipe', 'pipe', 'ignore'] });
    return JSON.parse(r.trim().split('\n').pop()).filter((w) => /[a-z]/i.test(w));
  } catch {
    return [];
  }
}
