import { applyResolutions } from './import-catalog.js';
import { randomUUID } from 'node:crypto';
import { parseList } from '../public/list-transfer.js';

const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
export function previewImport(body) {
  if (!['buy', 'wish', 'collection'].includes(body.list)) fail(400, 'Escolha uma lista de destino.');
  if (!['Magic', 'Pokémon', 'Yu-Gi-Oh!', 'Outros'].includes(body.game)) fail(400, 'Escolha o jogo.');
  if (!['auto', 'text', 'archidekt', 'ligamagic', 'csv', 'manabox', 'json'].includes(body.format)) fail(400, 'Formato inválido.');
  try { return parseList(body.text, body.format, body.game); } catch (error) { fail(400, error.message); }
}
export async function saveImport(store, userId, body) {
  const parsed = previewImport(body);
  if (!parsed.cards.length) fail(400, 'Nenhuma carta válida para importar.');
  if (parsed.errors.length && body.skipInvalid !== true) fail(400, 'Corrija as linhas inválidas ou autorize importar somente as válidas.');
  if (typeof body.batchId !== 'string' || !/^[a-f\d-]{36}$/i.test(body.batchId)) fail(400, 'Identificador da importação inválido. Atualize a prévia.');
  if (!['separate', 'merge'].includes(body.mode)) fail(400, 'Escolha como tratar cartas existentes.');
  applyResolutions(parsed, body.resolvedCards);
  return store.mutate(db => {
    db.importBatches ||= [];
    if (db.importBatches.some(batch => batch.userId === userId && batch.id === body.batchId)) return { imported: 0, duplicate: true };
    let folderId = body.folderId || null;
    if (body.newFolderName !== undefined) {
      const name = typeof body.newFolderName === 'string' ? body.newFolderName.trim() : '';
      if (!name || name.length > 80) fail(400, 'Informe um nome de pasta com até 80 caracteres.');
      if (db.folders.some(f => f.userId === userId && f.list === body.list && f.name.toLocaleLowerCase('pt-BR') === name.toLocaleLowerCase('pt-BR'))) fail(409, 'Essa pasta já existe. Selecione-a como destino.');
      folderId = randomUUID(); db.folders.push({ id: folderId, userId, list: body.list, name, banner: null, createdAt: new Date().toISOString() });
    } else if (folderId && !db.folders.some(f => f.id === folderId && f.userId === userId && f.list === body.list)) fail(404, 'Pasta não encontrada nesta lista.');
    const identity = e => JSON.stringify([e.name.toLowerCase(), e.game, e.set, e.setCode || '', e.collectorNumber || '', e.finish, e.language, e.condition, e.category || '', e.colorTags || [], e.notes || '', e.target ?? null, e.priority]);
    let merged = 0;
    for (const { line, ...card } of parsed.cards) {
      const current = body.mode === 'merge' && db.entries.find(e => e.userId === userId && e.list === body.list && (e.folderId || null) === folderId && identity(e) === identity(card));
      if (current) {
        if (current.quantity + card.quantity > 9999) fail(400, 'A soma das cópias de “' + card.name + '” ultrapassa 9999.');
        current.quantity += card.quantity; current.importBatch = body.batchId; merged++;
      } else db.entries.push({ ...card, id: randomUUID(), userId, list: body.list, folderId, importBatch: body.batchId, createdAt: new Date().toISOString() });
    }
    db.importBatches.push({ id: body.batchId, userId, createdAt: Date.now() });
    const own = db.importBatches.filter(batch => batch.userId === userId);
    if (own.length > 100) { const keep = new Set(own.slice(-100).map(batch => batch.id)); db.importBatches = db.importBatches.filter(batch => batch.userId !== userId || keep.has(batch.id)); }
    return { imported: parsed.cards.length, copies: parsed.copies, merged, skipped: parsed.errors.length };
  });
}
