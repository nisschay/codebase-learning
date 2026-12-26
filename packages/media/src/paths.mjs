import path from 'node:path';
import { fileURLToPath } from 'node:url';
export { HOME, CACHE, RUNS, expandHome } from 'learn-code/paths';

// Assets belong to this package; saved runs remain shared with the core.
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
