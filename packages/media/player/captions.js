// Keep decimals, file names and version numbers inside their sentence.
window.captionCues = function (text, start = 0, end = 1) {
  const cues = [];
  for (const match of text.matchAll(/[\s\S]+?(?:[.!?]+["')]*(?=\s|$)|$)/g)) {
    const sentence = match[0].trim();
    if (sentence) cues.push({ text: sentence, from: start + (end - start) * match.index / text.length });
  }
  return cues;
};
