import test from 'node:test';
import assert from 'node:assert/strict';
import { restoreApiPath } from '../api/index.js';

test('reescrita da Vercel preserva rotas aninhadas, parâmetros e cookies', () => {
  const req = { url:'/api/index?__route=entries%2Fcard-id%2Foffers', query:{__route:'entries/card-id/offers'}, headers:{cookie:'session=test'} };
  restoreApiPath(req);
  assert.equal(req.url,'/api/entries/card-id/offers');
  assert.equal(req.headers.cookie,'session=test');
  const search={url:'/api/index?__route=cards&q=Krenko',query:{__route:'cards',q:'Krenko'}};
  restoreApiPath(search);
  assert.equal(search.url,'/api/cards?q=Krenko');
  const queryOnly={url:'/api/index',query:{__route:'cards',q:'Sol Ring'}};
  restoreApiPath(queryOnly);
  assert.equal(queryOnly.url,'/api/cards?q=Sol+Ring');
  const original={url:'/api/entries/card-id/buy'};
  restoreApiPath(original);
  assert.equal(original.url,'/api/entries/card-id/buy');
});
