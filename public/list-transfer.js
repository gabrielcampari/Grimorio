const clean = (value, max = 200) => String(value ?? '').trim().slice(0, max);
const key = value => clean(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const languages = { english: 'en', ingles: 'en', portuguese: 'pt', portugues: 'pt', 'ptbr': 'pt', spanish: 'es', espanhol: 'es', japanese: 'ja', japones: 'ja', german: 'de', alemao: 'de', french: 'fr', frances: 'fr', italian: 'it', italiano: 'it', russian: 'ru', russo: 'ru', korean: 'ko', chinesesimplified: 'zhs', chinesetraditional: 'zht' };
function language(value) { return languages[key(value)] || clean(value, 30) || 'Qualquer'; }
function finish(value) {
  const v = key(value);
  if (['etched', 'etchedfoil', 'foilgravado'].includes(v)) return 'Foil gravado';
  return ['f', 'foil', 'true', 'yes', 'sim', '1', 'premium'].includes(v) ? 'Foil' : 'Normal';
}
function condition(value) { return ({ nearmint: 'NM', mint: 'M', lightlyplayed: 'SP', excellent: 'SP', moderatelyplayed: 'MP', heavilyplayed: 'HP', damaged: 'Danificada' })[key(value)] || clean(value, 30) || 'NM'; }
function fields(row) {
  if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('Registro inválido.');
  const name = clean(row.name), quantity = Number(row.quantity ?? 1);
  if (typeof row.name !== 'string' || !name || String(row.name).length > 200 || /[\r\n]/.test(name)) throw Error('Nome de carta ausente ou muito longo.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 9999) throw Error('Quantidade deve ser de 1 a 9999.');
  const setCode = clean(row.setCode, 20), setName = clean(row.setName), collectorNumber = clean(row.collectorNumber, 30);
  let set = clean(row.set);
  if (!set) set = [setName || setCode, collectorNumber].filter(Boolean).join(' · ');
  const colorTags = Array.isArray(row.colorTags) ? row.colorTags.slice(0, 12).map(tag => ({ label: clean(tag.label, 80), color: /^#[0-9a-f]{6}$/i.test(tag.color) ? tag.color.toLowerCase() : '' })).filter(tag => tag.label) : [];
  const catalogId = /^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(row.catalogId || '') ? row.catalogId : '';
  let image = '';
  try { const u = new URL(row.image); if (u.protocol === 'https:' && u.hostname === 'cards.scryfall.io' && !u.username && !u.password && !u.port) image = u.href; } catch {}
  const game = ['Magic', 'Pokémon', 'Yu-Gi-Oh!', 'Outros'].includes(row.game) ? row.game : 'Magic';
  return { ...(row.referencePrinting === true ? { referencePrinting: true } : {}), name, quantity, set, setCode, setName, collectorNumber, finish: finish(row.finish ?? row.foil), language: language(row.language), condition: condition(row.condition), category: clean(row.category), colorTags, game, catalogId, image, notes: clean(row.notes, 500), priority: ['high', 'normal', 'low'].includes(row.priority) ? row.priority : 'normal', target: Number.isFinite(row.target) && row.target >= 0 && row.target <= 1000000 ? row.target : null };
}
// CSV/TSV reader: escaped quotes, quoted delimiters and multiline cells.
function csvRows(text, delimiter) {
  const rows = []; let row = [], cell = '', quoted = false, line = 1, start = 1;
  for (let i = 0; i <= text.length; i++) {
    const c = text[i];
    if (c === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else if (quoted || !cell) quoted = !quoted; else cell += c; }
    else if ((c === delimiter || c === '\n' || c === undefined) && !quoted) {
      row.push(cell.replace(/\r$/, '')); cell = '';
      if (c !== delimiter) { if (row.some(v => v.trim())) rows.push({ values: row, line: start }); row = []; start = line + 1; }
    } else if (c !== undefined) cell += c;
    if (c === '\n') line++;
  }
  if (quoted) throw Error('CSV com aspas não fechadas.');
  return rows;
}
const aliases = {
  name: ['name', 'cardname', 'nome', 'nomedacarta', 'carta'], quantity: ['quantity', 'qty', 'count', 'amount', 'quantidade', 'qtd'],
  setCode: ['setcode', 'editioncode', 'codigodaedicao'], setName: ['setname', 'editionname', 'nomedaedicao'], set: ['set', 'edition', 'edicao', 'expansion'],
  collectorNumber: ['collectornumber', 'cardnumber', 'number', 'numerodacarta', 'numero'], finish: ['foil', 'finish', 'printing', 'acabamento'], language: ['language', 'idioma', 'lingua'],
  condition: ['condition', 'condicao', 'estado'], category: ['category', 'categories', 'categoria'], colorTag: ['colortag', 'label', 'tag'], color: ['color', 'colour', 'cor'],
  colorTags: ['colortags'], catalogId: ['scryfallid', 'catalogid'], notes: ['notes', 'anotacoes'], game: ['game', 'jogo'], target: ['target', 'precoalvo'], priority: ['priority', 'prioridade'], image: ['image', 'imagem']
};
function textCard(raw, section) {
  let line = raw.trim(), category = section || '', colorTags = [], lang = '', cardFinish = 'Normal', state = 'NM';
  if (/^https?:\/\//i.test(line)) throw Error('Cole o conteúdo exportado da lista, em vez do link do site.');
  if (/^SB:\s*/i.test(line)) { category = 'Sideboard'; line = line.replace(/^SB:\s*/i, ''); }
  line = line.replace(/\^([^\^\r\n]*)\^/g, (_, tag) => { const m = tag.match(/^(.*?)(?:,\s*(#[0-9a-f]{6}))?$/i); colorTags.push({ label: m[1].trim(), color: m[2] || '' }); return ''; });
  line = line.replace(/\[([^\]\r\n]+)\]/g, (_, value) => { category = category ? category + '; ' + value : value; return ''; });
  line = line.replace(/\{([^}\r\n]+)\}/g, (_, value) => { if (/^(NM|M|SP|MP|HP|Danificada)$/i.test(value)) state = value; else lang = value; return ''; });
  line = line.replace(/(?:\*F\*|\(FOIL\)|\+FOIL)(?=\s|$)/gi, () => { cardFinish = 'Foil'; return ''; }).replace(/\*E\*/gi, () => { cardFinish = 'Foil gravado'; return ''; });
  const match = line.trim().match(/^(\d+)\s*[x×]?\s+(.+)$/i);
  if (!match) throw Error('Use quantidade e nome, por exemplo: 1x Sol Ring.');
  let name = match[2].trim(), setCode = '', collectorNumber = '';
  const printing = name.match(/\s+\(([^()]+)\)(?:\s+([\w★†-]+))?\s*$/u);
  if (printing) { setCode = printing[1]; collectorNumber = printing[2] || ''; name = name.slice(0, printing.index).trim(); }
  return fields({ quantity: Number(match[1]), name, setCode, collectorNumber, finish: cardFinish, language: lang, condition: state, category, colorTags });
}
export function parseList(input, format = 'auto', game = 'Magic') {
  if (typeof input !== 'string' || !input.trim()) throw Error('Cole uma lista ou selecione um arquivo.');
  if (input.length > 700000) throw Error('A lista excede o limite de 700 mil caracteres.');
  const text = input.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cards = [], errors = [], warnings = [];
  const first = text.split('\n').find(v => v.trim()) || '';
  if (format === 'auto') format = /^[\[{]/.test(text.trim()) && !/^\[[^\]]+\]\s*\n/.test(text.trim()) ? 'json' : /(?:name|nome|carta)["\s]*[,;\t]/i.test(first) || /[,;\t]["\s]*(?:name|nome|carta)/i.test(first) ? 'csv' : 'text';
  const add = (row, line, raw) => { try { const card = fields({ ...row, game: row.game || game }); cards.push({ ...card, line }); } catch (error) { errors.push({ line, message: error.message, raw: clean(raw, 250) }); } };
  if (format === 'json') {
    let value; try { value = JSON.parse(text); } catch { throw Error('JSON inválido. Se for uma lista de cartas, escolha Texto.'); }
    const rows = Array.isArray(value) ? value : value.entries;
    if (!Array.isArray(rows)) throw Error('O JSON precisa conter cartas ou a propriedade entries.');
    if (rows.length > 1000) throw Error('Importe no máximo 1000 registros por vez.');
    rows.forEach((row, index) => add(row, index + 1, JSON.stringify(row)));
    if (value.offers?.length) warnings.push('As ofertas do backup não serão importadas. Esta operação importa somente as cartas.');
  } else if (format === 'csv' || format === 'manabox') {
    const delimiter = ['\t', ';', ','].map(d => ({ d, n: csvRows(first, d)[0]?.values.length || 0 })).sort((a, b) => b.n - a.n)[0].d;
    const rows = csvRows(text, delimiter), headers = rows.shift()?.values.map(key) || [];
    if (!aliases.name.some(v => headers.includes(v))) throw Error('CSV sem coluna de nome. Use Name, Card name ou Nome.');
    if (rows.length > 1000) throw Error('Importe no máximo 1000 registros por vez.');
    const positions = Object.fromEntries(Object.entries(aliases).map(([field, names]) => [field, headers.findIndex(h => names.includes(h))]));
    for (const { values, line } of rows) {
      if (values.length !== headers.length) { errors.push({ line, raw: clean(values.join(delimiter), 250), message: 'Número de colunas diferente do cabeçalho.' }); continue; }
      const row = Object.fromEntries(Object.entries(positions).filter(([, i]) => i >= 0).map(([k, i]) => [k, values[i]]));
      if (row.quantity === '') row.quantity = 1;
      if (row.target !== undefined) row.target = row.target.trim() ? Number(row.target.replace(',', '.')) : null;
      if (row.colorTags) { try { row.colorTags = JSON.parse(row.colorTags); } catch { row.colorTags = []; warnings.push('Color tags inválidas na linha ' + line + '.'); } }
      else if (row.colorTag) row.colorTags = [{ label: row.colorTag, color: row.color }];
      add(row, line, values.join(delimiter));
    }
  } else {
    let section = '';
    const lines = text.split('\n'); if (lines.length > 1200) throw Error('Importe no máximo 1000 cartas por vez.');
    lines.forEach((raw, index) => {
      const value = raw.trim(); if (!value || /^#|^\/\//.test(value)) return;
      if (/^(?:Deck|Mainboard|Sideboard|Maybeboard|Commander|Companion|Comandante|Reserva):?$/i.test(value) || /^\[[^\]]+\]$/.test(value) || /^[^\d].*:$/.test(value)) { section = value.replace(/^\[|\]$|:$/g, ''); return; }
      try { const card = textCard(value, section); cards.push({ ...card, game, line: index + 1 }); } catch (error) { errors.push({ line: index + 1, message: error.message, raw: clean(raw, 250) }); }
    });
    if (cards.length > 1000) throw Error('Importe no máximo 1000 registros por vez.');
  }
  return { cards, errors, warnings: [...new Set(warnings)], format, copies: cards.reduce((sum, card) => sum + card.quantity, 0) };
}
function printing(entry) {
  if (entry.setCode || entry.setName || entry.collectorNumber) return { setCode: entry.setCode || entry.setName || '', collectorNumber: entry.collectorNumber || '' };
  const [setCode = '', collectorNumber = ''] = (entry.set || '').split(' · '); return { setCode, collectorNumber };
}
const safeCSV = value => { const s = String(value ?? ''); return '"' + (/^[\s]*[=+@-]/.test(s) ? "'" + s : s).replace(/"/g, '""') + '"'; };
export function exportList(entries, format = 'text', extra = {}) {
  if (format === 'json') return JSON.stringify({ version: 1, exportedAt: new Date().toISOString(), entries, ...extra }, null, 2);
  if (format === 'csv') {
    const headers = ['Name', 'Set code', 'Set name', 'Collector number', 'Foil', 'Quantity', 'Scryfall ID', 'Condition', 'Language', 'Category', 'Color tags', 'Notes', 'Game', 'Target', 'Priority', 'Image', 'List', 'Binder Name'];
    const rows = entries.map(e => { const p = printing(e); return [e.name, p.setCode, e.setName || '', p.collectorNumber, e.finish === 'Foil gravado' ? 'etched' : e.finish === 'Foil' ? 'foil' : 'normal', e.quantity, e.catalogId, e.condition, e.language, e.category, JSON.stringify(e.colorTags || []), e.notes, e.game, e.target, e.priority, e.image, e.list, extra.folders?.find(f => f.id === e.folderId)?.name || '']; });
    return '\uFEFF' + [headers, ...rows].map(row => row.map(safeCSV).join(',')).join('\r\n');
  }
  return entries.map(e => {
    if (format === 'simple') return e.quantity + ' ' + e.name;
    const p = printing(e);
    return [e.quantity + 'x', e.name, p.setCode ? '(' + p.setCode + ')' : '', p.collectorNumber, e.finish === 'Foil' ? '*F*' : e.finish === 'Foil gravado' ? '*E*' : '', e.language && e.language !== 'Qualquer' ? '{' + e.language + '}' : '', e.condition && e.condition !== 'NM' ? '{' + e.condition + '}' : '', e.category ? '[' + e.category + ']' : '', ...(e.colorTags || []).map(tag => '^' + tag.label + (tag.color ? ',' + tag.color : '') + '^')].filter(Boolean).join(' ');
  }).join('\n');
}
