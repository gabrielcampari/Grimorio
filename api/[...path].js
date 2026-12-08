import { createRequestHandler } from '../server/index.js';

let initialized;
export default async function handler(req, res) {
  if (process.env.GRIMORIO_IMPORT_TOKEN_HASH) { res.statusCode=503; res.setHeader('Content-Type','application/json'); res.setHeader('Cache-Control','no-store'); res.end(JSON.stringify({error:'Preparando seus dados para o acesso online. Aguarde alguns instantes.'})); return; }
  try {
    if (!initialized) {
      initialized = createRequestHandler({ hosted: true, secure: true });
      initialized.catch(() => { initialized = undefined; });
    }
    const handle = await initialized;
    return await handle(req, res);
  } catch {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.statusCode = 503;
    res.end(JSON.stringify({ error: process.env.DATABASE_URL || process.env.POSTGRES_URL ? 'Banco de dados temporariamente indisponível. Tente novamente em instantes.' : 'Cadastro e login aguardam a configuração do banco de dados online.' }));
  }
}
