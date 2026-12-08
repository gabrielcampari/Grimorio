import { normalizeFolders } from './folders.js';
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { dirname } from 'node:path';

export async function openStore(file) {
  let state;
  try { state = JSON.parse(await readFile(file, 'utf8')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; state = { users: [], sessions: [], entries: [], offers: [] }; }
  normalizeFolders(state);
  let queue = Promise.resolve();
  return {
    read: () => structuredClone(state),
    mutate(fn) {
      const operation = queue.then(async () => {
        const next = structuredClone(state);
        const result = fn(next);
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file + '.tmp', JSON.stringify(next), { mode: 0o600 });
        await rename(file + '.tmp', file);
        state = next;
        return result;
      });
      queue = operation.catch(() => {});
      return operation;
    }
  };
}
