import { normalizeFolders } from './folders.js';
export function emptyState() {
  return { users: [], sessions: [], entries: [], offers: [], folders: [], authAttempts: {} };
}

// Versioned writes prevent separate serverless instances from overwriting one another.
// This initial storage layout targets small groups; large installations should split entities into tables.
export function createPostgresStore(query, { maxRetries = 12 } = {}) {
  async function readRecord() {
    const rows = await query('SELECT revision, data FROM grimorio_state WHERE id = 1', []);
    if (!rows[0]) throw new Error('Banco não inicializado. Execute npm run db:setup.');
    return rows[0];
  }
  return {
    async read() { return normalizeFolders(structuredClone((await readRecord()).data)); },
    async mutate(callback) {
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        const { revision, data } = await readRecord();
        const next = structuredClone(data);
        normalizeFolders(next);
        const result = callback(next);
        if (result instanceof Promise) throw new Error('A alteração de estado deve ser síncrona.');
        const changed = await query('UPDATE grimorio_state SET data = $1::jsonb, revision = revision + 1 WHERE id = 1 AND revision = $2 RETURNING revision', [JSON.stringify(next), revision]);
        if (changed.length) return result;
        await new Promise(resolve => setTimeout(resolve, Math.min(100, 5 * (attempt + 1))));
      }
      throw Object.assign(new Error('Muitas alterações simultâneas. Tente novamente.'), { status: 503 });
    }
  };
}

export async function connectPostgresStore(connectionString) {
  const { neon } = await import('@neondatabase/serverless');
  const sql = neon(connectionString);
  return createPostgresStore((text, values) => sql.query(text, values));
}
