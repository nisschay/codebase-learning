// From a checked storyboard to the finished run: narration, stills and the video.
// Shared by `learn` and by `render --run`, which re-renders a saved run without asking Claude anything.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { shareFiles } from './share.mjs';
import { CACHE } from './paths.mjs';
import { prepare, loadRuns } from './storyboard.mjs';
import { narrate } from './voice.mjs';
import { stills, renderVideo } from './render.mjs';

export async function finish(run, sb, repo, { video = true, open = false, log = console.log } = {}) {
  log('voicing with Kokoro...');
  const narration = path.join(run, 'narration');
  const durations = narrate(sb, narration, path.join(CACHE, 'voice'), 1, log);
  const data = prepare(sb, repo, durations, loadRuns(path.join(run, 'traces')));
  fs.rmSync(path.join(run, 'explainer.mp4'), { force: true });
  shareFiles(data, run);
  const stillsDir = path.join(run, 'stills');
  fs.rmSync(stillsDir, { recursive: true, force: true });
  const st = await stills(data, stillsDir);
  log(`${sb.scenes.length} scenes, ${(st.total / 60).toFixed(1)} min; stills in ${stillsDir}`);
  let out = null;
  if (video) {
    log('rendering...');
    out = path.join(run, 'explainer.mp4');
    await renderVideo(data, narration, out, { log });
    log('wrote ' + out);
    if (open && process.platform === 'darwin') spawnSync('open', [out]);
  }
  if (sb.next?.length) console.log('\nGood next questions:\n' + sb.next.map((q) => `  - ${q}`).join('\n'));
  return { total: st.total, video: out };
}
