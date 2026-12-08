// Self-contained HTML pages (the reading page, the areas map): one file with the fonts, the styles, the scripts and
// the data inlined, so it opens from disk or a chat attachment and can be passed around as it is.
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { ROOT } from './paths.mjs';

const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// The player's bundled fonts as data URIs, so the page never waits on a network font.
function fontFaces() {
  return read('player', 'fonts', 'fonts.css').replace(/url\(([^)]+\.woff2)\)/g, (_, f) => `url(data:font/woff2;base64,${fs.readFileSync(path.join(ROOT, 'player', 'fonts', f)).toString('base64')})`);
}

// pages/<name>.html with its placeholders filled. JSON goes inside a <script> tag, so "<" is escaped.
export function buildPage(name, data) {
  return read('pages', `${name}.html`)
    .replace('/*@FONTS@*/', () => fontFaces())
    .replace('/*@BASE@*/', () => read('pages', 'base.css'))
    .replace('/*@HIGHLIGHT@*/', () => read('player', 'highlight.js'))
    .replace('/*@DATA@*/', () => JSON.stringify(data).replace(/</g, '\\u003c'));
}

// Opens a URL or a file in the default browser; quietly does nothing where there is none (the path is printed anyway).
export function openBrowser(url) {
  const cmd = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  try { spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref(); } catch { /* nothing to open it with */ }
}
