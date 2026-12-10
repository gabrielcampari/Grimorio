import { normalizeName } from './card-search.js';
import { parseList } from '../public/list-transfer.js';
const quote = value => '"' + String(value).replace(/["\\]/g, ' ') + '"';
export function printingConstraints(card) {
  const [edition = '', number = ''] = (card.set || '').split(' · ');
  return { edition: card.setCode || card.setName || edition, number: card.collectorNumber || number };
}
export function createImportResolver({ fetchImpl = fetch, pause = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const cache = new Map(); let queue = Promise.resolve(), last = 0;
  async function resolveOne(card) {
    if (card.game !== 'Magic') return { ...card, catalogStatus: 'unsupported', catalogMessage: 'Catálogo automático disponível para Magic.' };
    if (card.image && card.set && card.catalogId) return { ...card, catalogStatus: 'kept' };
    const constraint = printingConstraints(card), explicitLanguage = card.language && card.language !== 'Qualquer';
    const cacheKey = JSON.stringify([card.name, constraint, card.language, card.finish, card.catalogId]);
    let data = cache.get(cacheKey);
    try {
      if (!data) {
        const slot = queue.then(async () => { await pause(Math.max(0, 130 - (Date.now() - last))); last = Date.now(); }); queue = slot.catch(() => {}); await slot;
        const language = explicitLanguage ? 'lang:' + quote(card.language) : '(lang:pt or lang:en)';
        const query = [language, 'game:paper', 'name:' + quote(card.name), constraint.edition ? 'set:' + quote(constraint.edition) : '', constraint.number ? 'cn:' + quote(constraint.number) : '', 'is:' + (card.finish === 'Foil' ? 'foil' : card.finish === 'Foil gravado' ? 'etched' : 'nonfoil')].filter(Boolean).join(' ');
        const path = card.catalogId ? '/cards/' + encodeURIComponent(card.catalogId) : '/cards/search?unique=prints&include_multilingual=true&order=released&dir=desc&q=' + encodeURIComponent(query);
        const response = await fetchImpl('https://api.scryfall.com' + path, { headers: { 'User-Agent': 'GrimorioTCG/0.1 (collection import)', Accept: 'application/json' }, signal: AbortSignal.timeout(9000) });
        if (response.status === 404) return { ...card, catalogStatus: 'unresolved', catalogMessage: 'Nome ou versão exata não encontrada. Confira a grafia, edição e idioma.' };
        if (!response.ok) throw Error('Catálogo indisponível');
        const result = await response.json(); data = result.data || [result];
        if (cache.size >= 1000) cache.delete(cache.keys().next().value); cache.set(cacheKey, data);
      }
      const exact = data.filter(c => {
        const names = [c.name, c.printed_name, ...(c.card_faces || []).flatMap(f => [f.name, f.printed_name]), c.card_faces?.map(f => f.printed_name || f.name).join(' // ')];
        if (!names.some(name => name && normalizeName(name) === normalizeName(card.name))) return false;
        if (constraint.edition && ![c.set, c.set_name].some(set => normalizeName(set) === normalizeName(constraint.edition))) return false;
        if (constraint.number && String(c.collector_number).toLowerCase() !== constraint.number.toLowerCase()) return false;
        if (explicitLanguage && c.lang !== card.language) return false;
        return c.finishes?.includes(card.finish === 'Foil' ? 'foil' : card.finish === 'Foil gravado' ? 'etched' : 'nonfoil');
      }).sort((a, b) => {
        const translated = c => normalizeName(c.printed_name || c.card_faces?.map(f => f.printed_name || f.name).join(' // ')) === normalizeName(card.name);
        return Number(translated(b)) - Number(translated(a));
      });
      const found = exact[0];
      if (!found) return { ...card, catalogStatus: 'unresolved', catalogMessage: 'Nenhuma correspondência exata para esta versão. Os dados originais foram mantidos.' };
      const image = found.image_uris?.normal || found.card_faces?.[0]?.image_uris?.normal || '';
      return { ...card, image: card.image || image, catalogId: found.id, englishName: found.name, set: `${found.set_name} · ${found.collector_number}`, setCode: found.set, setName: found.set_name, collectorNumber: found.collector_number, language: explicitLanguage ? card.language : found.lang, referencePrinting: card.referencePrinting === true || !constraint.edition && !constraint.number, catalogStatus: image ? 'resolved' : 'unresolved', catalogMessage: !constraint.edition && !constraint.number ? 'Edição de referência: a lista não especificou uma versão.' : 'Versão da lista encontrada no catálogo.' };
    } catch { return { ...card, catalogStatus: 'unavailable', catalogMessage: 'Não foi possível consultar o catálogo. Revise ou tente novamente.' }; }
  }
  return async cards => {
    if (!Array.isArray(cards) || !cards.length || cards.length > 8) throw Object.assign(new Error('Consulte de 1 a 8 cartas por lote.'), { status: 400 });
    const parsed = parseList(JSON.stringify(cards), 'json');
    if (parsed.errors.length) throw Object.assign(new Error('Cartas inválidas para consulta.'), { status: 400 });
    const batch = parsed.cards.filter(card => card.game === 'Magic' && !card.catalogId && (!card.language || ['Qualquer', 'en'].includes(card.language)) && (!printingConstraints(card).edition || /^[a-z0-9]{2,8}$/i.test(printingConstraints(card).edition)));
    if (batch.length) {
      try {
        const slot = queue.then(async () => { await pause(Math.max(0, 200 - (Date.now() - last))); last = Date.now(); }); queue = slot.catch(() => {}); await slot;
        const identifiers = batch.map(card => { const c = printingConstraints(card); return c.edition && c.number ? { set: c.edition, collector_number: c.number } : { name: card.name, ...(c.edition ? { set: c.edition } : {}) }; });
        const response = await fetchImpl('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'GrimorioTCG/0.1 (collection import)', Accept: 'application/json' }, body: JSON.stringify({ identifiers }), signal: AbortSignal.timeout(9000) });
        if (response.ok) {
          const result = await response.json();
          for (const card of batch) {
            const constraint = printingConstraints(card), matches = (result.data || []).filter(c => [c.name, c.printed_name].some(name => name && normalizeName(name) === normalizeName(card.name)) && c.finishes?.includes(card.finish === 'Foil' ? 'foil' : card.finish === 'Foil gravado' ? 'etched' : 'nonfoil') && (!constraint.edition || [c.set,c.set_name].some(set => normalizeName(set) === normalizeName(constraint.edition))) && (!constraint.number || String(c.collector_number) === constraint.number));
            if (matches.length) { if (cache.size >= 1000) cache.delete(cache.keys().next().value); cache.set(JSON.stringify([card.name, constraint, card.language, card.finish, card.catalogId]), matches); }
          }
        }
      } catch { /* Exact localized lookups below remain available if collection fails. */ }
    }
    return Promise.all(parsed.cards.map((card, i) => resolveOne({ ...card, line: cards[i].line ?? card.line })));
  };
}

// Keep all user fields; accept only sanitized catalog metadata belonging to the reviewed row.
export function applyResolutions(parsed, resolutions) {
  if (resolutions === undefined) return parsed;
  if (!Array.isArray(resolutions) || resolutions.length !== parsed.cards.length) throw Object.assign(new Error('Atualize a prévia antes de importar.'), { status: 400 });
  const sanitized = parseList(JSON.stringify(resolutions), 'json');
  if (sanitized.errors.length) throw Object.assign(new Error('Dados do catálogo inválidos.'), { status: 400 });
  parsed.cards = parsed.cards.map((card, i) => {
    const resolved = sanitized.cards[i], raw = resolutions[i], constraint = printingConstraints(card);
    if (raw.line !== card.line || raw.name !== card.name || raw.quantity !== card.quantity) throw Object.assign(new Error('A lista mudou. Atualize a prévia.'), { status: 400 });
    if (!resolved.catalogId || !resolved.image) return card;
    if (constraint.number && constraint.number !== resolved.collectorNumber || constraint.edition && ![resolved.setCode, resolved.setName, resolved.set.split(' · ')[0]].some(value => normalizeName(value) === normalizeName(constraint.edition))) throw Object.assign(new Error('A versão consultada não corresponde à lista.'), { status: 400 });
    return { ...card, image: card.image || resolved.image, catalogId: resolved.catalogId, set: resolved.set, setCode: resolved.setCode, setName: resolved.setName, collectorNumber: resolved.collectorNumber, language: card.language === 'Qualquer' ? resolved.language : card.language, referencePrinting: card.referencePrinting === true || !constraint.edition && !constraint.number };
  });
  return parsed;
}
