import { neon } from '@neondatabase/serverless';
import { readFile } from 'node:fs/promises';
import { emptyState } from '../server/postgres-store.js';

const connectionString = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!connectionString) { console.error('Configure DATABASE_URL no .env ou no ambiente.'); process.exit(1); }
try {
  const sql = neon(connectionString);
  const schema = await readFile(new URL('../server/schema.sql', import.meta.url), 'utf8');
  await sql.query(schema, []);
  await sql.query('INSERT INTO grimorio_state (id, data) VALUES (1, $1::jsonb) ON CONFLICT (id) DO NOTHING', [JSON.stringify(emptyState())]);
  console.log('Banco inicializado. Dados existentes foram preservados.');
} catch { console.error('Não foi possível inicializar o banco. Verifique a conexão e as permissões; credenciais não foram exibidas.'); process.exitCode = 1; }
