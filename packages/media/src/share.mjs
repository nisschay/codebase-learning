import fs from 'node:fs';
import path from 'node:path';

const stamp = seconds => {
  const ms = Math.round(seconds * 1000);
  return `${String(Math.floor(ms / 3600000)).padStart(2, '0')}:${String(Math.floor(ms / 60000) % 60).padStart(2, '0')}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`;
};

// Split words proportionally within the recorded narration, including the pause before an answer.
// Timings are approximate subtitles, not word alignment.
export function shareFiles(data, run) {
  const cues = [], transcript = ['# ' + data.title, ''];
  let offset = 0;
  function add(text, start, end) {
    if (!text || end <= start) return;
    const words = text.trim().split(/\s+/);
    const size = Math.ceil(words.length / Math.ceil(words.length / 9));
    for (let i = 0; i < words.length; i += size) {
      const chunk = words.slice(i, i + size);
      cues.push(`${cues.length + 1}\n${stamp(start + (end - start) * i / words.length)} --> ${stamp(start + (end - start) * Math.min(i + size, words.length) / words.length)}\n${chunk.join(' ')}\n`);
    }
  }
  for (const sc of data.scenes) {
    if (sc.say) transcript.push('## ' + (sc.title || sc.id), '', sc.say, '', ...(sc.reveal ? [sc.reveal, ''] : []));
    const start = offset + sc.lead;
    add(sc.say, start, start + sc.audio * (sc.sayEnd ?? 1));
    if (sc.reveal) add(sc.reveal, start + sc.audio * sc.revealAt, start + sc.audio);
    offset += sc.dur;
  }
  fs.writeFileSync(path.join(run, 'captions.srt'), cues.join('\n'));
  fs.writeFileSync(path.join(run, 'transcript.md'), transcript.join('\n'));
}
