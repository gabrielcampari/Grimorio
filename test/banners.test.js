import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server/index.js';

test('banners de pastas: validação, isolamento, persistência e remoção independente das cartas', async t => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'grimorio-banners-'));
  const file = path.join(dir, 'db.json');
  let server = await createApp({ dataFile: file });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  let base = `http://127.0.0.1:${server.address().port}`;
  t.after(async () => { await new Promise(resolve => server.close(resolve)); await rm(dir, { recursive: true, force: true }); });
  const call = async (route, method = 'GET', body, cookie) => {
    const response = await fetch(base + route, { method, headers: { ...(cookie ? { Cookie: cookie } : {}), ...(method !== 'GET' ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
    return { status: response.status, body: await response.json(), cookie: response.headers.get('set-cookie')?.split(';')[0] };
  };
  const signup = async email => (await call('/api/register', 'POST', { name: 'Jogador', email, password: 'banner-test-password' })).cookie;
  const a = await signup('a@banners.test'), b = await signup('b@banners.test');
  const banner = { name: 'Krenko, Mob Boss', image: 'https://cards.scryfall.io/art_crop/front/a/b/test.jpg', catalogId: 'sample-test-card' };
  const created = await call('/api/folders', 'POST', { name: 'Krenko', banner }, a);
  assert.equal(created.status, 201);
  assert.deepEqual(created.body.folder.banner, banner);
  const id = created.body.folder.id;
  assert.equal((await call(`/api/folders/${id}`, 'PATCH', { banner: null }, b)).status, 404);
  assert.equal((await call('/api/data', 'GET', undefined, b)).body.folders.length, 0);
  for (const image of ['javascript:alert(1)', 'http://cards.scryfall.io/card.jpg', 'https://example.com/card.jpg', 'https://cards.scryfall.io.evil.test/card.jpg', 'https://user:secret@cards.scryfall.io/card.jpg']) {
    const result = await call(`/api/folders/${id}`, 'PATCH', { name: 'Não deve ser salvo', banner: { ...banner, image } }, a);
    assert.equal(result.status, 400);
  }
  assert.equal((await call(`/api/folders/${id}`, 'PATCH', { banner: { image: banner.image } }, a)).status, 400);
  assert.equal((await call('/api/data', 'GET', undefined, a)).body.folders[0].name, 'Krenko');
  const card = await call('/api/entries', 'POST', { name: banner.name, game: 'Magic', list: 'collection', quantity: 1, image: banner.image, folderId: id }, a);
  await call(`/api/entries/${card.body.entry.id}`, 'DELETE', undefined, a);
  assert.deepEqual((await call('/api/data', 'GET', undefined, a)).body.folders[0].banner, banner);
  assert.equal((await call(`/api/folders/${id}`, 'PATCH', { name: 'Krenko Commander' }, a)).status, 200);
  assert.deepEqual((await call('/api/data', 'GET', undefined, a)).body.folders[0].banner, banner);
  await new Promise(resolve => server.close(resolve));
  server = await createApp({ dataFile: file });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  assert.deepEqual((await call('/api/data', 'GET', undefined, a)).body.folders[0].banner, banner);
  assert.equal((await call(`/api/folders/${id}`, 'PATCH', { banner: null }, a)).status, 200);
  assert.equal((await call('/api/data', 'GET', undefined, a)).body.folders[0].banner, null);
  assert.equal((await call('/api/folders', 'POST', { name: 'Sem banner' }, a)).status, 201);
});
