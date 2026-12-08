import { neon } from '@neondatabase/serverless';
import { readFile } from 'node:fs/promises';

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const filename = process.argv[2];
if (!connectionString || !filename || !process.argv.includes('--confirm')) {
  console.error('Configure DATABASE_URL e execute: npm run db:import -- data/db.json --confirm');
  process.exit(1);
}
try {
  const state = JSON.parse(await readFile(filename, 'utf8'));
  for (const field of ['users', 'entries', 'offers']) if (!Array.isArray(state[field])) throw new Error('Formato inválido');
  if (state.folders !== undefined && !Array.isArray(state.folders)) throw new Error('Formato inválido');
  const data = { users: state.users, entries: state.entries, offers: state.offers, folders: state.folders || [], sessions: [], authAttempts: {} };
  const sql = neon(connectionString);
  const updated = await sql.query(`UPDATE grimorio_state SET data = $1::jsonb, revision = revision + 1 WHERE id = 1 AND data->'users' = '[]'::jsonb AND data->'entries' = '[]'::jsonb AND data->'offers' = '[]'::jsonb AND data->'folders' = '[]'::jsonb AND data->'sessions' = '[]'::jsonb RETURNING id`, [JSON.stringify(data)]);
  if (!updated.length) throw new Error('Destino não vazio ou não inicializado');
  console.log('Contas, cartas, ofertas e pastas importadas. Entre novamente com sua senha atual.');
} catch { console.error('Importação não concluída. Confira o arquivo e a conexão. O banco de destino precisa estar inicializado e vazio. Nenhum banco existente foi sobrescrito.'); process.exitCode = 1; }
