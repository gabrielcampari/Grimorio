import { createRequestHandler } from '../server/index.js';

export function restoreApiPath(req) {
  const url = new URL(req.url, 'http://localhost');
  const route = req.query?.__route ?? url.searchParams.get('__route');
  if (route !== null && route !== undefined) {
    url.searchParams.delete('__route');
    for (const [key, value] of Object.entries(req.query || {})) {
      if (key === '__route' || url.searchParams.has(key)) continue;
      for (const item of Array.isArray(value) ? value : [value]) url.searchParams.append(key, String(item));
    }
    const path = (Array.isArray(route) ? route.join('/') : String(route)).replace(/^\/+/, '');
    req.url = '/api/' + path + (url.searchParams.size ? '?' + url.searchParams.toString() : '');
  }
}

let initialized;
export default async function handler(req, res) {
  try {
    restoreApiPath(req);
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
