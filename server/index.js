import { createImportResolver, applyResolutions } from './import-catalog.js';
import { bulkEntries } from './bulk.js';
import { createCardSearch } from './card-search.js';
import { previewImport, saveImport } from './import-routes.js';
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { randomBytes, randomUUID, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { openStore } from './store.js';
import { connectPostgresStore } from './postgres-store.js';

const root = fileURLToPath(new URL('../public/', import.meta.url));
const hash = value => createHash('sha256').update(value).digest('hex');
const publicUser = ({ id, name, email }) => ({ id, name, email });
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const str = (v, max = 200) => typeof v === 'string' ? v.trim().slice(0, max) : '';
const positive = (v, max = 9999) => Number.isInteger(v) && v > 0 && v <= max;
const validURL = v => { try { return ['https:', 'http:'].includes(new URL(v).protocol); } catch { return false; } };
function validateBanner(value) {
  if (value === null) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value) || typeof value.name !== 'string' || !value.name.trim() || value.name.trim().length > 200 || typeof value.image !== 'string' || value.image.length > 2000) fail(400, 'Escolha uma carta válida para o banner.');
  let url;
  try { url = new URL(value.image); } catch { fail(400, 'Imagem de banner inválida.'); }
  if (url.protocol !== 'https:' || url.hostname !== 'cards.scryfall.io' || url.username || url.password || url.port) fail(400, 'Escolha uma imagem do catálogo Scryfall.');
  return { name: value.name.trim(), image: url.href, catalogId: str(value.catalogId, 50) };
}
const searchCards = createCardSearch();
const importResolver = createImportResolver();

export async function createRequestHandler(options = {}) {
  const hosted = options.hosted ?? Boolean(process.env.VERCEL);
  const secure = options.secure ?? (hosted || process.env.COOKIE_SECURE === 'true');
  const dataFile = options.dataFile || process.env.DATA_FILE || fileURLToPath(new URL('../data/db.json', import.meta.url));
  const databaseURL = options.databaseURL ?? (Object.hasOwn(options, 'dataFile') ? '' : process.env.DATABASE_URL || process.env.POSTGRES_URL);
  if (hosted && !databaseURL && !options.store) throw new Error('Configure DATABASE_URL antes de publicar.');
  const store = options.store || (databaseURL ? await connectPostgresStore(databaseURL) : await openStore(dataFile));
  return async (req, res) => {
    const send = (code, body) => { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
    try {
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
      res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' https://cards.scryfall.io; style-src 'self'; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'");
      const url = new URL(req.url, 'http://localhost');
      if (!url.pathname.startsWith('/api/')) {
        if (!['GET', 'HEAD'].includes(req.method)) return send(405, { error: 'Método não permitido.' });
        const names = { '/': 'index.html', '/app.js': 'app.js', '/list-transfer.js': 'list-transfer.js', '/selection-gesture.js': 'selection-gesture.js', '/styles.css': 'styles.css', '/sw.js': 'sw.js', '/manifest.webmanifest': 'manifest.webmanifest', '/icon.svg': 'icon.svg', '/icon-180.png': 'icon-180.png', '/icon-192.png': 'icon-192.png', '/icon-512.png': 'icon-512.png' };
        const name = names[url.pathname];
        if (!name) return send(404, { error: 'Página não encontrada.' });
        const mime = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', svg: 'image/svg+xml', png: 'image/png' };
        res.writeHead(200, { 'Content-Type': `${mime[name.split('.').pop()]}; charset=utf-8`, 'Cache-Control': 'no-cache' });
        const file = await readFile(path.join(root, name));
        return res.end(req.method === 'HEAD' ? undefined : file);
      }
      if (!['GET', 'HEAD'].includes(req.method)) {
        const origin = req.headers.origin;
        if (origin && new URL(origin).host !== req.headers.host) fail(403, 'Origem não permitida.');
        if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'Envie dados JSON.');
      }
      const bodyLimit = ['/api/import', '/api/import/preview'].includes(url.pathname) ? 1200000 : 40000;
      let body = {};
      if (['POST', 'PATCH', 'PUT'].includes(req.method)) {
        if (req.body !== undefined) {
          if (Buffer.isBuffer(req.body) || typeof req.body === 'string') {
            if (Buffer.byteLength(req.body) > bodyLimit) fail(413, 'Dados muito grandes.');
            try { body = JSON.parse(req.body.toString() || '{}'); } catch { fail(400, 'JSON inválido.'); }
          } else {
            if (Buffer.byteLength(JSON.stringify(req.body)) > bodyLimit) fail(413, 'Dados muito grandes.');
            body = req.body;
          }
        } else {
          const chunks = []; let size = 0;
          for await (const chunk of req) { size += chunk.length; if (size > bodyLimit) fail(413, 'Dados muito grandes.'); chunks.push(chunk); }
          try { body = JSON.parse(Buffer.concat(chunks).toString() || '{}'); } catch { fail(400, 'JSON inválido.'); }
        }
        if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Dados inválidos.');
      }
      const token = req.headers.cookie?.split(';').map(c => c.trim()).find(c => c.startsWith('session='))?.slice(8);
      const state = await store.read();
      const session = token && state.sessions.find(s => s.token === hash(token) && s.expires > Date.now());
      const user = session && state.users.find(u => u.id === session.userId);
      const cookie = (value, age) => res.setHeader('Set-Cookie', `session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${age}${secure ? '; Secure' : ''}`);
      if (url.pathname === '/api/me' && req.method === 'GET') return send(200, { user: user ? publicUser(user) : null });
      if (['/api/register', '/api/login'].includes(url.pathname) && req.method === 'POST') {
        const email = str(body.email, 254).toLowerCase();
        const ip = hosted ? str(req.headers['x-forwarded-for'], 200).split(',')[0].trim() || 'unknown' : req.socket?.remoteAddress || 'unknown';
        const moment = Date.now();
        await store.mutate(db => {
          db.authAttempts ||= {};
          for (const [key, times] of Object.entries(db.authAttempts)) {
            const recent = times.filter(time => time > moment - 900000);
            if (recent.length) db.authAttempts[key] = recent; else delete db.authAttempts[key];
          }
          const limits = [[hash('ip:' + ip), 75], [hash('email:' + email), 25]];
          for (const [key, limit] of limits) if ((db.authAttempts[key] || []).length >= limit) fail(429, 'Muitas tentativas. Aguarde 15 minutos.');
          for (const [key] of limits) (db.authAttempts[key] ||= []).push(moment);
        });
        const password = body.password;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof password !== 'string' || password.length < 10 || password.length > 128) fail(400, 'Informe um e-mail válido e senha de 10 a 128 caracteres.');
        let account;
        const newToken = randomBytes(32).toString('hex');
        await store.mutate(db => {
          if (url.pathname === '/api/register') {
            if (!str(body.name, 80)) fail(400, 'Informe seu nome.');
            if (db.users.some(u => u.email === email)) fail(409, 'Já existe uma conta com este e-mail.');
            const salt = randomBytes(16).toString('hex');
            account = { id: randomUUID(), name: str(body.name, 80), email, salt, password: scryptSync(password, salt, 64).toString('hex') };
            db.users.push(account);
          } else {
            account = db.users.find(u => u.email === email);
            const derived = scryptSync(password, account?.salt || 'missing-account', 64);
            if (!account || !timingSafeEqual(derived, Buffer.from(account.password, 'hex'))) fail(401, 'E-mail ou senha incorretos.');
          }
          db.sessions = db.sessions.filter(s => s.expires > Date.now());
          db.sessions.push({ token: hash(newToken), userId: account.id, expires: Date.now() + 30 * 86400000 });
        });
        cookie(newToken, 30 * 86400);
        return send(200, { user: publicUser(account) });
      }
      if (!user) fail(401, 'Entre na sua conta para continuar.');
      if (url.pathname === '/api/logout' && req.method === 'POST') {
        await store.mutate(db => { db.sessions = db.sessions.filter(s => s.token !== hash(token)); });
        cookie('', 0); return send(200, { ok: true });
      }
      if (url.pathname === '/api/import/resolve' && req.method === 'POST') return send(200, { cards: await (options.importResolver || importResolver)(body.cards) });
      if (url.pathname === '/api/entries/resolve' && req.method === 'POST') {
        if (!Array.isArray(body.ids) || !body.ids.length || body.ids.length > 8 || body.ids.some(id => typeof id !== 'string')) fail(400, 'Selecione de 1 a 8 cartas por lote.');
        const originals = [...new Set(body.ids)].map(id => state.entries.find(e => e.id === id && e.userId === user.id));
        if (originals.some(e => !e)) fail(404, 'Carta não encontrada.');
        const resolved = await (options.importResolver || importResolver)(originals.map((e, i) => ({ ...e, line: i + 1 })));
        let updated = 0;
        await store.mutate(db => {
          for (let i = 0; i < originals.length; i++) {
            const original = originals[i], current = db.entries.find(e => e.id === original.id && e.userId === user.id);
            if (!current || ['name', 'set', 'setCode', 'setName', 'collectorNumber', 'language', 'finish', 'image'].some(key => current[key] !== original[key])) continue;
            if (!resolved[i]?.catalogId || !resolved[i]?.image || resolved[i].catalogStatus === 'kept') continue;
            const card = applyResolutions({ cards: [{ ...original, line: i + 1 }] }, [{ ...resolved[i], name: original.name, quantity: original.quantity, line: i + 1 }]).cards[0];
            for (const key of ['image', 'catalogId', 'set', 'setCode', 'setName', 'collectorNumber', 'language', 'referencePrinting']) current[key] = card[key];
            updated++;
          }
        });
        return send(200, { updated, unresolved: resolved.filter(c => ['unresolved', 'unavailable', 'unsupported'].includes(c.catalogStatus)).map(c => ({ name: c.name, message: c.catalogMessage })) });
      }
      if (url.pathname === '/api/import/preview' && req.method === 'POST') return send(200, previewImport(body));
      if (url.pathname === '/api/import' && req.method === 'POST') return send(201, await saveImport(store, user.id, body));
      if (url.pathname === '/api/cards' && req.method === 'GET') {
        const q = str(url.searchParams.get('q'), 160);
        if (q.length < 2) fail(400, 'Digite pelo menos dois caracteres.');
        return send(200, { cards: await searchCards(q) });
      }
      if (url.pathname === '/api/folders' && req.method === 'POST') {
        const name = typeof body.name === 'string' ? body.name.trim() : '';
        if (!name || name.length > 80) fail(400, 'Informe um nome de pasta com até 80 caracteres.');
        const folder = { id: randomUUID(), userId: user.id, name, list: body.list ?? 'buy', banner: body.banner === undefined ? null : validateBanner(body.banner), createdAt: new Date().toISOString() };
        await store.mutate(db => {
          db.folders ||= [];
          if (db.folders.some(f => f.userId === user.id && f.list === folder.list && f.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) fail(409, 'Você já tem uma pasta com esse nome.');
          if (!['buy', 'wish', 'collection'].includes(folder.list)) fail(400, 'Lista inválida.');
          db.folders.push(folder);
        });
        return send(201, { folder });
      }
      const copyMatch = url.pathname.match(/^\/api\/(entries|folders)\/([^/]+)\/copy$/);
      if (copyMatch && req.method === 'POST') {
        await store.mutate(db => {
          const source = db[copyMatch[1]].find(item => item.id === copyMatch[2] && item.userId === user.id);
          if (!source) fail(404, 'Item não encontrado.');
          const list = body.list;
          if (!['buy', 'wish', 'collection'].includes(list) || list === source.list) fail(400, 'Escolha outra lista.');
          const cards = copyMatch[1] === 'folders' ? db.entries.filter(e => e.userId === user.id && e.folderId === source.id) : [source];
          if (!cards.length) fail(400, 'Esta pasta ainda não tem cartas.');
          if (copyMatch[1] === 'entries' && (!positive(body.quantity) || body.quantity > source.quantity)) fail(400, 'Quantidade inválida.');
          let folderId = body.folderId || null;
          if (body.newFolderName !== undefined) {
            const name = typeof body.newFolderName === 'string' ? body.newFolderName.trim() : '';
            if (!name || name.length > 80) fail(400, 'Informe um nome de pasta com até 80 caracteres.');
            if (db.folders.some(f => f.userId === user.id && f.list === list && f.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) fail(409, 'Já existe uma pasta com esse nome nesta lista.');
            const origin = copyMatch[1] === 'folders' ? source : db.folders.find(f => f.id === source.folderId);
            folderId = randomUUID();
            db.folders.push({ id: folderId, userId: user.id, list, name, banner: origin?.banner || null, createdAt: new Date().toISOString() });
          } else if (folderId && !db.folders.some(f => f.id === folderId && f.userId === user.id && f.list === list)) fail(404, 'Pasta não encontrada nesta lista.');
          for (const card of cards) {
            const quantity = copyMatch[1] === 'folders' ? card.quantity : body.quantity;
            const copy = { ...card, id: randomUUID(), list, folderId, quantity, createdAt: new Date().toISOString() };
            db.entries.push(copy);
            for (const offer of db.offers.filter(o => o.entryId === card.id && o.userId === user.id)) db.offers.push({ ...offer, id: randomUUID(), entryId: copy.id });
          }
        });
        return send(201, { ok: true });
      }
      const folderMatch = url.pathname.match(/^\/api\/folders\/([^/]+)$/);
      if (folderMatch && ['PATCH', 'DELETE'].includes(req.method)) {
        await store.mutate(db => {
          db.folders ||= [];
          const folder = db.folders.find(f => f.id === folderMatch[1] && f.userId === user.id);
          if (!folder) fail(404, 'Pasta não encontrada.');
          if (req.method === 'DELETE') {
            db.folders = db.folders.filter(f => f.id !== folder.id);
            for (const entry of db.entries) if (entry.userId === user.id && entry.folderId === folder.id) entry.folderId = null;
          } else {
            if (!Object.hasOwn(body, 'name') && !Object.hasOwn(body, 'banner')) fail(400, 'Informe o nome ou o banner da pasta.');
            if (Object.hasOwn(body, 'name')) {
              const name = typeof body.name === 'string' ? body.name.trim() : '';
              if (!name || name.length > 80) fail(400, 'Informe um nome de pasta com até 80 caracteres.');
              if (db.folders.some(f => f.id !== folder.id && f.userId === user.id && f.list === folder.list && f.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) fail(409, 'Você já tem uma pasta com esse nome.');
              folder.name = name;
            }
            if (Object.hasOwn(body, 'banner')) folder.banner = validateBanner(body.banner);
          }
        });
        return send(200, { ok: true });
      }

      if (url.pathname === '/api/data' && req.method === 'GET') return send(200, { entries: state.entries.filter(e => e.userId === user.id), offers: state.offers.filter(o => o.userId === user.id), folders: (state.folders || []).filter(f => f.userId === user.id) });
      if (url.pathname === '/api/entries/bulk' && req.method === 'POST') return send(200, await bulkEntries(store, user.id, body));
      if (url.pathname === '/api/entries' && req.method === 'POST') {
        const name = str(body.name), game = str(body.game, 40), list = body.list;
        if (!name || !['Magic', 'Pokémon', 'Yu-Gi-Oh!', 'Outros'].includes(game) || !['buy', 'wish', 'collection'].includes(list) || !positive(body.quantity)) fail(400, 'Confira nome, jogo, lista e quantidade.');
        if (body.target !== null && body.target !== undefined && (!Number.isFinite(body.target) || body.target < 0 || body.target > 1000000)) fail(400, 'Preço alvo inválido.');
        const entry = { id: randomUUID(), userId: user.id, name, game, list, quantity: body.quantity, set: str(body.set), language: str(body.language, 30) || 'Qualquer', condition: str(body.condition, 30) || 'NM', finish: ['Foil', 'Foil gravado'].includes(body.finish) ? body.finish : 'Normal', target: body.target ?? null, priority: ['high', 'normal', 'low'].includes(body.priority) ? body.priority : 'normal', notes: str(body.notes, 500), image: typeof body.image === 'string' && /^https:\/\/cards\.scryfall\.io\//.test(body.image) ? body.image : '', folderId: null, catalogId: str(body.catalogId, 50), createdAt: new Date().toISOString() };
        await store.mutate(db => {
          if (body.folderId !== undefined && body.folderId !== null && body.folderId !== '') {
            if (typeof body.folderId !== 'string' || !(db.folders || []).some(f => f.id === body.folderId && f.userId === user.id && f.list === list)) fail(404, 'Pasta não encontrada.');
            entry.folderId = body.folderId;
          }
          db.entries.push(entry);
        }); return send(201, { entry });
      }
      const match = url.pathname.match(/^\/api\/entries\/([^/]+)(?:\/(buy|offers))?$/);
      if (match) {
        const id = match[1], action = match[2];
        const entry = state.entries.find(e => e.id === id && e.userId === user.id);
        if (!entry) fail(404, 'Carta não encontrada.');
        if (action === 'offers' && req.method === 'POST') {
          if (!str(body.store) || !Number.isFinite(body.price) || body.price < 0 || body.price > 1000000 || !positive(body.stock) || (body.url && !validURL(body.url))) fail(400, 'Informe loja, preço, estoque e um link válido (opcional).');
          const offer = { id: randomUUID(), entryId: id, userId: user.id, store: str(body.store), city: str(body.city), price: body.price, stock: body.stock, url: str(body.url, 2000), checkedAt: new Date().toISOString(), source: 'manual' };
          await store.mutate(db => db.offers.push(offer)); return send(201, { offer });
        }
        if (action === 'buy' && req.method === 'POST') {
          await store.mutate(db => {
            const current = db.entries.find(e => e.id === id && e.userId === user.id);
            if (!current) fail(404, 'Carta não encontrada.');
            if (current.list === 'collection') fail(400, 'Esta carta já está na coleção.');
            const quantity = body.quantity ?? 1;
            if (!positive(quantity) || quantity > current.quantity) fail(400, 'Quantidade inválida.');
            const owned = db.entries.find(e => e.userId === user.id && e.list === 'collection' && (e.folderId || null) === null && e.name === current.name && e.game === current.game && e.set === current.set && e.finish === current.finish && e.condition === current.condition && e.language === current.language);
            if (owned) owned.quantity += quantity;
            else db.entries.push({ ...current, id: randomUUID(), list: 'collection', folderId: null, quantity });
            current.quantity -= quantity;
            if (!current.quantity) { db.entries = db.entries.filter(e => e.id !== id); db.offers = db.offers.filter(o => o.entryId !== id); }
          }); return send(200, { ok: true });
        }
        if (!action && req.method === 'PATCH') {
          const hasList = Object.hasOwn(body, 'list'), hasFolder = Object.hasOwn(body, 'folderId');
          if (!hasList && !hasFolder) fail(400, 'Informe a lista ou a pasta a alterar.');
          if (hasList && !['buy', 'wish', 'collection'].includes(body.list)) fail(400, 'Lista inválida.');
          await store.mutate(db => {
            const current = db.entries.find(e => e.id === id && e.userId === user.id);
            if (!current) fail(404, 'Carta não encontrada.');
            if (hasFolder) {
              const folderId = body.folderId === '' || body.folderId === null ? null : body.folderId;
              if (folderId !== null && (typeof folderId !== 'string' || !(db.folders || []).some(f => f.id === folderId && f.userId === user.id && f.list === (hasList ? body.list : current.list)))) fail(404, 'Pasta não encontrada.');
              current.folderId = folderId;
            }
            if (hasList) { if (current.list !== body.list && !hasFolder) current.folderId = null; current.list = body.list; }
          }); return send(200, { ok: true });
        }
        if (!action && req.method === 'DELETE') {
          await store.mutate(db => { db.entries = db.entries.filter(e => e.id !== id); db.offers = db.offers.filter(o => o.entryId !== id); }); return send(200, { ok: true });
        }
      }
      const offerMatch = url.pathname.match(/^\/api\/offers\/([^/]+)$/);
      if (offerMatch && req.method === 'DELETE') { await store.mutate(db => { db.offers = db.offers.filter(o => !(o.id === offerMatch[1] && o.userId === user.id)); }); return send(200, { ok: true }); }
      fail(404, 'Recurso não encontrado.');
    } catch (error) { if (!error.status) console.error('Falha interna no Grimório:', error.code || error.name); send(error.status || 500, { error: error.status ? error.message : 'Não foi possível concluir. Tente novamente.' }); }
  };
}
export async function createApp(options) {
  return http.createServer(await createRequestHandler(options));
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = await createApp();
  server.listen(Number(process.env.PORT || 3000), process.env.HOST || '127.0.0.1', () => console.log(`Grimório TCG em http://localhost:${process.env.PORT || 3000}`));
}
