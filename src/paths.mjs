// Where things live. The tool's own files sit next to src/; what it makes goes under LEARN_CODE_HOME.
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const HOME = path.resolve((process.env.LEARN_CODE_HOME || path.join(os.homedir(), '.learn-code')).replace(/^~/, os.homedir()));
export const CACHE = path.join(HOME, 'cache'); // snapshots, workspaces, voice clips, question menus
export const RUNS = path.join(HOME, 'runs'); // one folder per video or tutor session
export const expandHome = (p) => path.resolve(p.replace(/^~(?=$|\/)/, os.homedir()));
