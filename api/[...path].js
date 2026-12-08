import { createRequestHandler } from '../server/index.js';

let initialized;
export default async function handler(req, res) {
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
    res.end(JSON.stringify({ error: 'Banco de dados indisponível. Verifique a configuração do projeto.' }));
  }
}
