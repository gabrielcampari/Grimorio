import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

test('contas, isolamento, ofertas, compra parcial e persistência', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'grimorio-test-'));
  const file = path.join(dir, 'db.json');
  let server = await createApp({ dataFile: file });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  async function call(route, method = 'GET', data, cookie) {
    const response = await fetch(base + route, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }) }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  }
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(await home.text(), /Grimório/);
  assert.match(home.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  for (const asset of ['/app.js', '/styles.css', '/sw.js', '/icon.svg', '/manifest.webmanifest']) {
    assert.equal((await fetch(base + asset)).status, 200, asset);
  }
  const manifest = await (await fetch(base + '/manifest.webmanifest')).json();
  assert.equal(manifest.display, 'standalone');
  assert.equal((await call('/api/data')).status, 401);
  const first = await call('/api/register', 'POST', { name: 'Jogador A', email: 'a@example.com', password: 'senha-segura-123' });
  assert.equal(first.status, 200); assert.ok(first.cookie);
  assert.equal(first.body.user.password, undefined);
  assert.equal((await call('/api/login', 'POST', { email: 'a@example.com', password: 'senha-errada-123' })).status, 401);
  const a = first.cookie;
  const second = await call('/api/register', 'POST', { name: 'Jogador B', email: 'b@example.com', password: 'senha-segura-456' });
  const b = second.cookie;
  assert.equal((await call('/api/entries', 'POST', { name: 'Sol Ring', game: 'Magic', list: 'buy', quantity: -1 }, a)).status, 400);
  const created = await call('/api/entries', 'POST', { name: 'Sol Ring', game: 'Magic', set: 'Commander', list: 'buy', quantity: 2, target: 12 }, a);
  assert.equal(created.status, 201);
  const id = created.body.entry.id;
  assert.equal((await call('/api/data', 'GET', undefined, b)).body.entries.length, 0);
  assert.equal((await call(`/api/entries/${id}/buy`, 'POST', {}, b)).status, 404);
  assert.equal((await call(`/api/entries/${id}/offers`, 'POST', { store: 'Loja', price: 10, stock: 3, url: 'javascript:alert(1)' }, a)).status, 400);
  const offer = await call(`/api/entries/${id}/offers`, 'POST', { store: 'Loja de teste', price: 10.5, stock: 3, url: 'https://example.com/carta' }, a);
  assert.equal(offer.status, 201);
  assert.equal((await call('/api/data', 'GET', undefined, b)).body.offers.length, 0);
  assert.equal((await call(`/api/entries/${id}/buy`, 'POST', { quantity: 3 }, a)).status, 400);
  assert.equal((await call(`/api/entries/${id}/buy`, 'POST', { quantity: 1 }, a)).status, 200);
  let data = (await call('/api/data', 'GET', undefined, a)).body;
  assert.equal(data.entries.find(e => e.list === 'buy').quantity, 1);
  assert.equal(data.entries.find(e => e.list === 'collection').quantity, 1);
  await call(`/api/entries/${id}/buy`, 'POST', { quantity: 1 }, a);
  data = (await call('/api/data', 'GET', undefined, a)).body;
  assert.equal(data.entries.length, 1); assert.equal(data.entries[0].quantity, 2); assert.equal(data.offers.length, 0);
  await new Promise(resolve => server.close(resolve));
  server = await createApp({ dataFile: file });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await call('/api/data', 'GET', undefined, a)).body.entries[0].quantity, 2);
  const csrf = await fetch(base + '/api/logout', { method: 'POST', headers: { Cookie: a, Origin: 'https://other.example', 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(csrf.status, 403);
  assert.equal((await call('/api/logout', 'POST', {}, a)).status, 200);
  assert.equal((await call('/api/data', 'GET', undefined, a)).status, 401);
});

test('compras simultâneas não duplicam a quantidade desejada', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'grimorio-race-'));
  const server = await createApp({ dataFile: path.join(dir, 'db.json') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = await fetch(base + '/api/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'C', email: 'c@example.com', password: 'senha-segura-789' }) });
  const headers = { 'Content-Type': 'application/json', Cookie: auth.headers.get('set-cookie').split(';')[0] };
  const response = await fetch(base + '/api/entries', { method: 'POST', headers, body: JSON.stringify({ name: 'Island', game: 'Magic', list: 'buy', quantity: 1 }) });
  const { entry } = await response.json();
  const results = await Promise.all([1, 2].map(() => fetch(base + `/api/entries/${entry.id}/buy`, { method: 'POST', headers, body: '{"quantity":1}' })));
  assert.deepEqual(results.map(r => r.status).sort(), [200, 404]);
  const data = await (await fetch(base + '/api/data', { headers })).json();
  assert.equal(data.entries.length, 1); assert.equal(data.entries[0].quantity, 1);
});
