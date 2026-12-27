import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { UsageError } from 'learn-code/errors';
import { RUNS } from 'learn-code/paths';
export { HOME, CACHE, RUNS, expandHome } from 'learn-code/paths';

// Assets belong to this package; saved runs remain shared with the core.
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function slugify(text) {
  const slug = text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug && slug.length <= 48) return slug;
  const hash = crypto.createHash('sha256').update(text).digest('hex').slice(0, 10);
  return (slug.slice(0, 37) || 'lesson') + '-' + hash;
}

// A rerender replaces outputs. Only --run takes an arbitrary directory.
export function runFolder(slug) {
  if (!slug || slug === '.' || slug === '..' || /[/\\\0]/.test(slug)) throw new UsageError('--slug must be a folder name.');
  const dir = path.join(RUNS, slug);
  if (fs.lstatSync(dir, { throwIfNoEntry: false })?.isSymbolicLink()) throw new UsageError('The run folder is a symlink.');
  return dir;
}
