import { bindLongPress } from './selection-gesture.js';
import { exportList } from './list-transfer.js';
const $ = (s, parent = document) => parent.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const symbols = { buy: '▤', wish: '♡', collection: '▥', event: '✧' };
let user, entries = [], offers = [], view = 'buy', query = '', game = 'all', order = 'priority', offline = false, installPrompt;
let authMode = 'login';
let selectedIds = new Set(), selectionMode = false, suppressCardClickUntil = 0;
let folders = [], folderFilter = 'all', folderGallery = false;
const labels = { buy: 'Lista de compras', wish: 'Wishlist', collection: 'Minha coleção', event: 'Modo evento' };
const toast = message => { $('#toast').textContent = message; $('#toast').classList.add('visible'); setTimeout(() => $('#toast').classList.remove('visible'), 4500); };
async function api(url, method = 'GET', data, signal) {
  const response = await fetch(url, { method, signal, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const json = await response.json();
  if (!response.ok) { if (response.status === 401 && user) { sessionStorage.removeItem('grimorio-offline'); user = null; auth(); } throw Object.assign(new Error(json.error || 'Não foi possível concluir a solicitação.'), { status: response.status }); }
  return json;
}
function snapshot() { sessionStorage.setItem('grimorio-offline', JSON.stringify({ user, entries, offers, folders, at: new Date().toISOString() })); }
async function refresh() { const data = await api('/api/data'); entries = data.entries; offers = data.offers; folders = data.folders || []; if (folderFilter !== 'all' && !folders.some(f => f.id === folderFilter)) folderFilter = 'all'; offline = false; snapshot(); render(); }
function stats(entry) {
  const list = offers.filter(o => o.entryId === entry.id && o.stock > 0).sort((a, b) => a.price - b.price);
  return { list, min: list[0], avg: list.length ? list.reduce((s, o) => s + o.price, 0) / list.length : null };
}
function auth() {
  $('#app').innerHTML = `<main class="auth-layout"><section class="auth-story"><a class="brand" href="/">✧ <span>grimório<span class="brand-dot">.</span></span></a><div><div class="eyebrow">SEU PRÓXIMO DRAW COMEÇA AQUI</div><h1>Menos procura.<br>Mais <em>jogo.</em></h1><p>Da wishlist à pasta de trocas. Todas as suas cartas, planos e melhores achados em um só lugar.</p><div class="fan"><div>✧<small>COLECIONE</small></div><div>◇<small>DESCUBRA</small></div><div>✳<small>JOGUE</small></div></div></div><p class="footnote">MAGIC · POKÉMON · YU-GI-OH! · E MAIS</p></section><section class="auth-panel"><div class="auth-box"><span class="tag">SEU INVENTÁRIO, ORGANIZADO</span><h2>${authMode === 'login' ? 'Bem-vindo de volta.' : 'Abra seu grimório.'}</h2><p>${authMode === 'login' ? 'Entre para organizar seus decks em qualquer dispositivo.' : 'Crie sua conta e comece pela próxima carta.'}</p><form id="auth-form">${authMode === 'register' ? '<label>Seu nome<input name="name" autocomplete="name" maxlength="80" required></label>' : ''}<label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>Senha<input name="password" type="password" minlength="10" maxlength="128" autocomplete="${authMode === 'login' ? 'current-password' : 'new-password'}" required placeholder="Pelo menos 10 caracteres"></label><p id="auth-error" class="error" role="alert"></p><button class="primary full">${authMode === 'login' ? 'Entrar na minha conta' : 'Criar minha conta'}</button></form><p class="auth-switch">${authMode === 'login' ? 'Ainda não tem conta?' : 'Já tem uma conta?'} <button class="text-button" id="auth-switch">${authMode === 'login' ? 'Criar conta' : 'Entrar'}</button></p><div class="auth-note">◇ Suas listas são privadas e vinculadas à sua conta.</div></div></section></main>`;
  $('#auth-switch').onclick = () => { authMode = authMode === 'login' ? 'register' : 'login'; auth(); };
  $('#auth-form').onsubmit = async e => {
    e.preventDefault(); const button = $('button', e.target); button.disabled = true;
    try { const result = await api(`/api/${authMode}`, 'POST', Object.fromEntries(new FormData(e.target))); user = result.user; await refresh(); }
    catch (error) { if ($('#auth-error')) $('#auth-error').textContent = error.message; }
    finally { button.disabled = false; }
  };
}
function render() {
  if (!user) return auth();
  const buy = entries.filter(e => e.list === activeList() && folderMatches(e));
  const priced = buy.filter(e => stats(e).min);
  const total = priced.reduce((s, e) => s + stats(e).min.price * e.quantity, 0);
  const savings = priced.reduce((s, e) => { const p = stats(e); return s + (p.avg - p.min.price) * e.quantity; }, 0);
  let items = entries.filter(e => e.list === (view === 'event' ? 'buy' : view) && folderMatches(e) && (game === 'all' || e.game === game) && `${e.name} ${e.set} ${e.notes} ${e.category || ''} ${(e.colorTags || []).map(t => t.label).join(' ')}`.toLowerCase().includes(query.toLowerCase()));
  items.sort((a, b) => order === 'name' ? a.name.localeCompare(b.name) : order === 'price' ? (stats(a).min?.price ?? Infinity) - (stats(b).min?.price ?? Infinity) : ({ high: 0, normal: 1, low: 2 }[a.priority] - { high: 0, normal: 1, low: 2 }[b.priority]));
  const visibleIds = new Set(items.map(e => e.id));
  selectedIds = new Set([...selectedIds].filter(id => visibleIds.has(id)));
  $('#app').innerHTML = `<div class="app-layout ${view === 'event' ? 'event-mode' : ''}"><aside class="sidebar"><a class="brand" href="/">✧ <span>grimório<span class="brand-dot">.</span></span></a><div class="workspace"><span class="workspace-icon">G</span><div>Meu espaço<small>Seu universo de cartas</small></div></div><div class="nav-label">ORGANIZAR</div><nav>${Object.entries(labels).map(([id, label]) => `<button class="nav-button ${view === id ? 'active' : ''}" data-view="${id}"><span>${symbols[id]}</span>${label}${id !== 'event' ? `<small>${entries.filter(e => e.list === id).reduce((s, e) => s + e.quantity, 0)}</small>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="mobile-tip"><span>◇</span><b>Sua lista vai com você</b><p>Abra no celular e adicione à tela inicial para ter o Grimório sempre à mão.</p><button id="install" class="text-button">Como instalar</button></div><div class="profile"><span class="avatar">${esc(user.name[0].toUpperCase())}</span><div>${esc(user.name)}<small>Conta pessoal</small></div><button id="logout" title="Sair da conta" aria-label="Sair da conta">⏻</button></div></div></aside><main class="main"><header class="topbar"><span>Meu espaço <span class="crumb">/</span> ${labels[view]}</span><div><span class="desktop muted">Feito para quem joga.</span><button id="import" class="text-button" ${offline ? 'disabled' : ''}>Importar</button><button id="export" class="text-button">Exportar</button></div></header><div class="content">${offline ? '<div class="offline" role="status">Você está offline. Exibindo a última lista salva nesta sessão; reconecte para fazer alterações.</div>' : ''}<div class="page-heading"><div><div class="eyebrow">${view === 'event' ? 'LEVE SÓ O QUE IMPORTA' : 'CADA CARTA, UM NOVO PLANO'}</div><h1>${labels[view]}<span class="title-dot">.</span></h1><p>${{ buy: 'Seu próximo upgrade começa com uma lista bem organizada.', wish: 'Guarde os próximos achados que merecem um lugar no seu deck.', collection: 'Todas as cartas que já fazem parte da sua história.', event: 'Veja suas cartas em grade e marque as compras durante o evento.' }[view]}</p></div><button class="primary" id="add" ${offline ? 'disabled' : ''}>＋ Adicionar carta</button></div><section class="stats"><article><span>${{ buy: 'Cartas para comprar', wish: 'Cartas desejadas', collection: 'Cartas na coleção' }[activeList()]} <span>▤</span></span><strong>${buy.reduce((s, e) => s + e.quantity, 0)}<small>cópias</small></strong><p>${buy.length} cartas diferentes na lista</p></article><article><span>Menores preços <span>◇</span></span><strong>${money(total)}</strong><p>${priced.length}/${buy.length} cartas com ofertas · sem frete</p></article><article><span>Economia nas ofertas <span>✧</span></span><strong class="lime">${money(savings)}</strong><p>Comparado à média das ofertas cadastradas</p></article></section>${view === 'event' ? '<div class="event-banner"><span>✧</span><div><b>Pronto para a próxima mesa.</b><p>Ao comprar, marque uma cópia. Ela entra na coleção e sai da lista.</p></div></div>' : '<div class="notice"><span>ⓘ</span><p><b>Preços brasileiros, com fonte.</b> Registre ofertas da LigaMagic e de lojas. Menor preço e média consideram apenas essas ofertas, por versão, idioma e estado. Integração automática ainda não configurada.</p></div>'}${folderSection()}<section class="list-section" ${folderGallery ? 'hidden' : ''}><div class="list-toolbar"><div class="tabs">${[['all', 'Todos os jogos'], ['Magic', 'Magic'], ['Pokémon', 'Pokémon'], ['Yu-Gi-Oh!', 'Yu-Gi-Oh!'], ['Outros', 'Outros']].map(([id, name]) => `<button data-game="${id}" class="${game === id ? 'selected' : ''}">${name}</button>`).join('')}</div><div class="filters"><button type="button" class="secondary selection-toggle" id="selection-toggle" aria-pressed="${selectionMode}" ${offline ? 'disabled' : ''}>${selectionMode ? 'Concluir seleção' : 'Selecionar'}</button><label class="search"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg></span><input id="filter" aria-label="Buscar nas suas cartas" placeholder="Buscar na lista..." value="${esc(query)}"></label><select id="sort" aria-label="Ordenar lista"><option value="priority" ${order === 'priority' ? 'selected' : ''}>Prioridade</option><option value="name" ${order === 'name' ? 'selected' : ''}>Nome</option><option value="price" ${order === 'price' ? 'selected' : ''}>Menor preço</option></select></div></div><div class="list-caption"><span>${items.length} ${items.length === 1 ? 'carta' : 'cartas'}</span><span>Ofertas em BRL · frete não incluído</span></div><div class="cards ${selectionMode ? 'selection-mode' : ''} ${view === 'event' ? 'event-grid' : ''}">${items.length ? items.map(card).join('') : `<div class="empty"><div>✧</div><h2>${entries.some(e => e.list === (view === 'event' ? 'buy' : view)) ? 'Nenhuma carta por aqui.' : 'Seu próximo achado começa aqui.'}</h2><p>${query || game !== 'all' ? 'Tente outro filtro ou uma nova busca.' : 'Busque no catálogo Magic ou cadastre uma carta de qualquer TCG.'}</p><button class="secondary" id="empty-add" ${offline ? 'disabled' : ''}>Adicionar minha primeira carta</button></div>`}</div></section>${selectionBar()}<footer>grimório. <span>Organize sua coleção. Aproveite o jogo.</span><span>Primeira versão · preços inseridos por você</span></footer></div></main><nav class="bottom-nav">${Object.entries(labels).map(([id, label]) => `<button data-view="${id}" class="${view === id ? 'active' : ''}"><span>${symbols[id]}</span>${id === 'collection' ? 'Coleção' : id === 'buy' ? 'Compras' : id === 'event' ? 'Evento' : label}</button>`).join('')}</nav></div>`;
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { clearSelection(); view = b.dataset.view; folderFilter = 'all'; folderGallery = false; render(); });
  document.querySelectorAll('[data-game]').forEach(b => b.onclick = () => { game = b.dataset.game; render(); });
  $('#filter').oninput = e => { const position = e.target.selectionStart; query = e.target.value; render(); $('#filter').focus(); $('#filter').setSelectionRange(position, position); };
  $('#sort').onchange = e => { order = e.target.value; render(); };
  document.querySelectorAll('[data-folder]').forEach(button => button.onclick = () => { folderFilter = button.dataset.folder; folderGallery = false; render(); });
  document.querySelectorAll('[data-folder-browse]').forEach(button => button.onclick = () => { clearSelection(); folderFilter = 'all'; folderGallery = button.dataset.folderBrowse === 'folders'; render(); });
  document.querySelectorAll('[data-new-folder]').forEach(button => button.onclick = () => folderDialog());
  document.querySelectorAll('[data-edit-folder]').forEach(button => button.onclick = () => folderDialog(button.dataset.editFolder));
  document.querySelectorAll('[data-delete-folder]').forEach(button => button.onclick = () => deleteFolder(button.dataset.deleteFolder));
  if ($('#rename-folder')) $('#rename-folder').onclick = () => folderDialog(folderFilter);
  if ($('#delete-folder')) $('#delete-folder').onclick = () => deleteFolder(folderFilter);
  $('#add').onclick = addDialog; if ($('#empty-add')) $('#empty-add').onclick = addDialog;
  $('#logout').onclick = async () => { try { await api('/api/logout', 'POST', {}); sessionStorage.removeItem('grimorio-offline'); user = null; entries = []; offers = []; folders = []; folderFilter = 'all'; folderGallery = false; auth(); } catch (e) { toast(e.message); } };
  $('#install').onclick = async () => { if (installPrompt) { await installPrompt.prompt(); installPrompt = null; } else toast('No Android: menu do navegador → Instalar app. No iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Requer HTTPS fora de localhost.'); };
  $('#export').onclick = () => exportDialog();
  $('#import').onclick = importDialog;
  document.querySelectorAll('[data-copy-folder]').forEach(b => b.onclick = () => copyDialog('folders', b.dataset.copyFolder));
  document.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => detail(b.dataset.detail));
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => buyCard(b.dataset.buy, b));
  bindSelection(items);
}
function card(e) {
  if (view === 'event') return eventCard(e);
  const p = stats(e);
  return `<article data-entry-id="${esc(e.id)}" class="card-row ${selectedIds.has(e.id) ? 'is-selected' : ''}">${selectionControl(e)}<button class="card-main" data-detail="${e.id}"><div class="card-art ${e.game === 'Pokémon' ? 'electric' : e.game === 'Yu-Gi-Oh!' ? 'violet' : ''}">${e.image ? `<img src="${esc(e.image)}" alt="" loading="lazy">` : '<span>✧</span>'}</div><div class="card-info"><div class="card-game">${esc(e.game)} ${e.priority === 'high' ? '<span class="priority">Prioridade alta</span>' : ''}</div><h3>${esc(e.name)}</h3><p>${esc(e.set || 'Edição não informada')}</p><div class="chips"><span>${esc(e.condition)}</span><span>${esc(e.language)}</span><span>${esc(e.finish)}</span><span>${e.quantity}×</span>${e.folderId ? `<span class="folder-chip">${esc(folders.find(f => f.id === e.folderId)?.name || 'Sem pasta')}</span>` : ''}</div></div></button><div class="price-info"><small>Menor oferta cadastrada</small><strong>${p.min ? money(p.min.price) : 'Sem cotação'}</strong><span>${p.min ? esc(p.min.store) : 'Adicione uma oferta'}</span>${p.avg !== null ? `<small>Média: ${money(p.avg)} · ${p.list.length} oferta(s)</small>` : ''}${e.target !== null ? `<small>Alvo: ${money(e.target)} ${p.min && p.min.price <= e.target ? '· Dentro do alvo' : ''}</small>` : ''}</div><div class="card-actions">${view === 'event' ? `<button class="primary" data-buy="${e.id}" ${offline ? 'disabled' : ''}>✓ Comprei 1</button>` : `<button class="secondary" data-detail="${e.id}">Ver detalhes</button>`}</div></article>`;
}
function eventCard(e) {
  const p = stats(e);
  const folder = folders.find(f => f.id === e.folderId);
  const max = p.list.length ? p.list[p.list.length - 1].price : null;
  return `<article data-entry-id="${esc(e.id)}" class="event-card ${selectedIds.has(e.id) ? 'is-selected' : ''}">${selectionControl(e)}<div class="event-card-meta"><span class="event-quantity">${e.quantity}× <small>para comprar</small></span><span>${esc(e.language)} · ${esc(e.condition)}</span></div><button type="button" class="event-card-name" data-detail="${e.id}"><h3>${esc(e.name)}</h3><span>${esc(e.set || 'Edição não informada')}</span></button><div class="event-card-tags"><span>${esc(e.game)}</span><span>${esc(e.finish)}</span>${e.priority === 'high' ? '<span class="event-priority">Prioridade alta</span>' : ''}${folder ? '<span>' + esc(folder.name) + '</span>' : ''}</div><button type="button" class="event-card-image" data-detail="${e.id}" aria-label="Ver detalhes de ${esc(e.name)}">${e.image ? '<img src="' + esc(e.image) + '" alt="' + esc(e.name) + '" loading="lazy">' : '<span class="event-image-placeholder"><span aria-hidden="true">✧</span><small>Imagem não disponível</small></span>'}</button><div class="event-card-prices">${p.min ? '<dl><div><dt>Menor</dt><dd class="lime">' + money(p.min.price) + '</dd></div><div><dt>Média</dt><dd>' + money(p.avg) + '</dd></div><div><dt>Maior</dt><dd>' + money(max) + '</dd></div></dl><p class="event-store">' + esc(p.min.store) + '</p><p class="event-price-source">Ofertas cadastradas · sem frete</p>' : '<p class="event-no-price">Sem cotação cadastrada</p><p class="event-price-source">Consulte ou adicione uma oferta nos detalhes.</p>'}${e.target !== null && e.target !== undefined ? '<p class="event-target">Preço alvo: ' + money(e.target) + '</p>' : ''}</div><div class="event-card-actions"><button type="button" class="secondary" data-detail="${e.id}">Ver detalhes</button><button type="button" class="primary" data-buy="${e.id}" ${offline ? 'disabled' : ''}>✓ Comprei 1</button></div></article>`;
}
function modal(html) { $('#modal').innerHTML = `<div class="dialog-head"><a class="mini-brand">✧ grimório.</a><button id="close-modal" aria-label="Fechar janela">×</button></div>${html}`; $('#close-modal').onclick = () => $('#modal').close(); if (!$('#modal').open) $('#modal').showModal(); }
function addDialog() {
  modal(`<h2>Uma nova carta no radar.</h2><p class="muted">Busque uma edição de Magic ou cadastre qualquer TCG.</p><form id="catalog-form" class="catalog-search"><input id="catalog-query" placeholder="Buscar carta: ex. Krenko" minlength="2" aria-label="Buscar carta Magic" aria-controls="catalog-results" aria-describedby="catalog-help" autocomplete="off" required><button class="secondary">Buscar Magic</button></form><p id="catalog-help" class="footnote">Busque em português ou inglês. Aceitamos nomes aproximados; digite pelo menos 2 letras para ver sugestões com imagem. Use Tab e Enter para escolher uma edição. Catálogo Magic: Scryfall.</p><div id="catalog-results" aria-live="polite" aria-atomic="true"></div><form id="entry-form"><label class="entry-folder-label">Pasta / deck<select name="folderId">${folderOptions(folderFilter === 'all' ? null : folderFilter)}</select></label><details id="entry-fields" class="entry-fields"><summary><span class="disclosure-chevron" aria-hidden="true"></span><span>Preencher ou ajustar informações da carta<small>Nome, jogo, edição, quantidade e demais detalhes</small></span></summary><div class="form-grid"><label class="span-2">Nome da carta<input name="name" required maxlength="200" autocomplete="off" aria-controls="catalog-results" placeholder="Digite para buscar uma carta Magic"></label><label>Jogo<select name="game"><option>Magic</option><option>Pokémon</option><option>Yu-Gi-Oh!</option><option>Outros</option></select></label><label>Adicionar a<select name="list"><option value="buy">Lista de compras</option><option value="wish">Wishlist</option><option value="collection">Coleção</option></select></label><label class="span-2">Edição / número<input name="set" maxlength="200" placeholder="Ex.: Dominaria United · 1"></label><label>Quantidade<input name="quantity" type="number" min="1" max="9999" value="1" required></label><label>Preço alvo unitário (R$)<input name="target" type="number" min="0" max="1000000" step="0.01" placeholder="Opcional"></label><label>Idioma<input name="language" value="Qualquer" maxlength="30"></label><label>Estado<select name="condition"><option>NM</option><option>SP</option><option>MP</option><option>HP</option><option>Danificada</option></select></label><label>Acabamento<select name="finish"><option>Normal</option><option>Foil</option><option>Foil gravado</option></select></label><label>Prioridade<select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="low">Baixa</option></select></label><label class="span-2">Anotações<textarea name="notes" maxlength="500" placeholder="Deck, loja ou evento em que procurar..."></textarea></label></div></details><p class="error" id="form-error" role="alert"></p><button class="primary full">Salvar carta</button></form>`);
  const form = $('#entry-form'); form.elements.list.value = view === 'event' ? 'buy' : view;
  form.elements.list.onchange = () => { form.elements.folderId.innerHTML = folderOptions(null, form.elements.list.value); };
  const fields = $('#entry-fields');
  form.addEventListener('invalid', () => { fields.open = true; }, true);
  let chosen, timer, controller, revision = 0;
  const input = $('#catalog-query');
  const results = $('#catalog-results');
  const searchForm = $('#catalog-form');
  const searchButton = $('button', searchForm);
  const localCache = new Map();
  function cancelSearch() {
    clearTimeout(timer);
    controller?.abort();
    revision++;
    results.removeAttribute('aria-busy');
    searchButton.disabled = false;
  }
  function preview(card) {
    results.innerHTML = '<div class="catalog-selection">' +
      (card.image ? '<img src="' + esc(card.image) + '" alt="' + esc(card.name) + '">' : '<span class="catalog-placeholder" aria-hidden="true">✧</span>') +
      '<div><b>✓ ' + esc(card.name) + '</b><small>' + esc(card.set) + ' · ' + esc(card.language) + '</small><small>Edição selecionada. Digite outra busca para trocar.</small></div></div>';
  }
  function showCards(cards) {
    results.innerHTML = cards.length ? (cards[0].approximate ? '<p class="footnote">Você quis dizer? Sugestões por semelhança — confira a carta e a edição.</p>' : '') + '<ul class="catalog-suggestions" aria-label="Sugestões de cartas Magic">' + cards.map((c, i) =>
      '<li><button type="button" data-result="' + i + '">' +
      (c.image ? '<img src="' + esc(c.image) + '" alt="' + esc(c.name) + '" loading="lazy">' : '<span class="catalog-placeholder" aria-hidden="true">✧</span>') +
      '<span><b>' + esc(c.name) + '</b>' + (c.englishName && c.englishName !== c.name ? '<small>' + esc(c.englishName) + '</small>' : '') + '<small>' + esc(c.set) + ' · ' + esc(c.language) + '</small></span><span class="catalog-pick">Selecionar</span></button></li>'
    ).join('') + '</ul>' : '<p class="footnote">Nenhuma carta encontrada. Tente outro trecho do nome em português ou inglês, ou cadastre manualmente.</p>';
    results.querySelectorAll('[data-result]').forEach(button => button.onclick = () => {
      cancelSearch();
      chosen = cards[Number(button.dataset.result)];
      for (const key of ['name', 'set', 'game', 'language']) form.elements[key].value = chosen[key];
      input.value = chosen.name;
      preview(chosen);
      $('summary', fields).focus();
    });
  }
  async function search(value) {
    cancelSearch();
    const text = value.trim();
    if (text.length < 2) { results.textContent = 'Digite pelo menos 2 letras para buscar cartas.'; return; }
    const current = revision;
    controller = new AbortController();
    searchButton.disabled = true;
    results.setAttribute('aria-busy', 'true');
    results.textContent = 'Buscando cartas no Scryfall…';
    try {
      let cards = localCache.get(text);
      if (!cards) {
        ({ cards } = await api('/api/cards?q=' + encodeURIComponent(text), 'GET', undefined, controller.signal));
        localCache.set(text, cards);
      }
      if (current !== revision || !results.isConnected || !$('#modal').open) return;
      showCards(cards);
    } catch (error) {
      if (error.name !== 'AbortError' && current === revision && results.isConnected) results.textContent = error.message;
    } finally {
      if (current === revision) { results.removeAttribute('aria-busy'); searchButton.disabled = false; }
    }
  }
  function schedule(value) {
    cancelSearch();
    chosen = null;
    if (form.elements.game.value !== 'Magic') { results.textContent = 'Busca automática disponível para Magic. Cadastre este TCG manualmente.'; return; }
    if (value.trim().length < 2) { results.textContent = 'Digite pelo menos 2 letras para buscar cartas.'; return; }
    results.textContent = 'Preparando sugestões…';
    timer = setTimeout(() => search(value), 400);
  }
  input.oninput = () => { form.elements.game.value = 'Magic'; schedule(input.value); };
  form.elements.name.oninput = () => { input.value = form.elements.name.value; schedule(form.elements.name.value); };
  form.elements.set.oninput = () => { chosen = null; cancelSearch(); results.textContent = ''; };
  form.elements.game.onchange = () => { chosen = null; cancelSearch(); results.textContent = form.elements.game.value === 'Magic' ? '' : 'Busca automática disponível para Magic. Cadastre este TCG manualmente.'; };
  searchForm.onsubmit = event => { event.preventDefault(); form.elements.game.value = 'Magic'; search(input.value); };
  $('#modal').addEventListener('close', cancelSearch, { once: true });
  form.onsubmit = async event => {
    event.preventDefault(); const button = $('button[type="submit"]', form) || $('button', form); button.disabled = true;
    const data = Object.fromEntries(new FormData(form));
    try { await api('/api/entries', 'POST', { ...data, quantity: Number(data.quantity), target: data.target === '' ? null : Number(data.target), image: chosen?.image || '', catalogId: chosen?.catalogId || '' }); $('#modal').close(); await refresh(); toast('Carta salva. Seu próximo plano está na lista.'); }
    catch (e) { if ($('#form-error')) $('#form-error').textContent = e.message; } finally { button.disabled = false; }
  };
}
async function buyCard(id, button) { if (button) button.disabled = true; try { await api(`/api/entries/${id}/buy`, 'POST', { quantity: 1 }); $('#modal').close(); await refresh(); toast('Uma cópia adicionada à coleção.'); } catch (e) { toast(e.message); if (button) button.disabled = false; } }
function detail(id) {
  const entry = entries.find(e => e.id === id); if (!entry) return;
  const p = stats(entry);
  modal(`<div class="detail-heading">${entry.image ? `<img class="detail-card-image" src="${esc(entry.image)}" alt="${esc(entry.name)}">` : ''}<div class="eyebrow">${esc(entry.game)}</div><h2>${esc(entry.name)}</h2><p>${esc(entry.set)} · ${esc(entry.language)} · ${esc(entry.condition)} · ${esc(entry.finish)} · ${entry.quantity} cópia(s)</p>${entry.category ? `<p>Categoria: ${esc(entry.category)}</p>` : ''}${entry.colorTags?.length ? `<p>Etiquetas: ${entry.colorTags.map(tag => esc(tag.label) + (tag.color ? ' (' + esc(tag.color) + ')' : '')).join(' · ')}</p>` : ''}${entry.referencePrinting ? '<p class="footnote">Edição de referência: a lista importada não informou uma versão.</p>' : ''}${entry.notes ? `<p>${esc(entry.notes)}</p>` : ''}</div><div class="detail-stats"><div><small>Menor oferta</small><strong>${p.min ? money(p.min.price) : '—'}</strong></div><div><small>Média das ofertas</small><strong>${p.avg !== null ? money(p.avg) : '—'}</strong></div></div><p class="footnote">Valores unitários, sem frete. A média é das ofertas abaixo, não de todo o mercado. Consulte estoque e preço na loja antes de comprar.</p><button type="button" class="secondary" id="detail-search" ${offline ? 'disabled' : ''}>Pesquisar outra carta</button><form id="assign-folder" class="assign-folder"><label>Pasta / deck<select name="folderId" ${offline ? 'disabled' : ''}>${folderOptions(entry.folderId, entry.list)}</select></label><button class="secondary" ${offline ? 'disabled' : ''}>Salvar pasta</button></form><h3 class="offers-heading">Onde encontrar</h3><div class="offers">${p.list.length ? p.list.map(o => `<article><div><b>${esc(o.store)}</b><small>${esc(o.city || 'Local não informado')} · ${o.stock} em estoque</small><small>Inserida por você · ${new Date(o.checkedAt).toLocaleString('pt-BR')}</small>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Abrir oferta</a>` : ''}</div><strong>${money(o.price)}</strong><button data-remove-offer="${o.id}" aria-label="Excluir oferta de ${esc(o.store)}" ${offline ? 'disabled' : ''}>×</button></article>`).join('') : '<p class="muted">Nenhuma cotação. Adicione ofertas para comparar.</p>'}</div><details ${!p.list.length ? 'open' : ''}><summary>Adicionar oferta de loja</summary><form id="offer-form"><p class="footnote">Cadastre uma oferta para esta edição, idioma, estado e acabamento.</p><div class="form-grid"><label>Loja<input name="store" required maxlength="200" placeholder="Ex.: nome da loja, não da carta" aria-describedby="store-help"><small id="store-help">Nome da loja que vende esta carta. Para buscar cartas, use “Pesquisar outra carta”.</small></label><label>Cidade / evento<input name="city" maxlength="200" placeholder="São Paulo / online"></label><label>Preço unitário (R$)<input name="price" type="number" min="0" max="1000000" step="0.01" required></label><label>Estoque<input name="stock" type="number" min="1" max="9999" value="1" required></label><label class="span-2">Link da oferta<input name="url" type="url" placeholder="https://..." maxlength="2000"></label></div><p class="error" id="offer-error" role="alert"></p><button class="secondary full" ${offline ? 'disabled' : ''}>Salvar oferta</button></form></details><div class="detail-actions">${entry.list !== 'collection' ? `<button class="primary" id="buy-one" ${offline ? 'disabled' : ''}>✓ Comprei uma cópia</button>` : ''}${['buy', 'wish', 'collection'].filter(list => list !== entry.list).map(list => `<button class="secondary" data-copy-entry="${list}" ${offline ? 'disabled' : ''}>Adicionar a ${esc(labels[list])}</button>`).join('')}<button class="danger" id="delete-entry" ${offline ? 'disabled' : ''}>Excluir carta</button></div>`);
  $('#detail-search').onclick = addDialog;
  $('#assign-folder').onsubmit = async event => {
    event.preventDefault(); const button = $('button', event.target); button.disabled = true;
    try { await api(`/api/entries/${id}`, 'PATCH', { folderId: event.target.elements.folderId.value || null }); await refresh(); detail(id); toast('Pasta da carta atualizada.'); }
    catch (error) { toast(error.message); button.disabled = false; }
  };
  $('#offer-form').onsubmit = async e => { e.preventDefault(); const button = $('button', e.target); button.disabled = true; const data = Object.fromEntries(new FormData(e.target)); try { await api(`/api/entries/${id}/offers`, 'POST', { ...data, price: Number(data.price), stock: Number(data.stock) }); await refresh(); detail(id); toast('Oferta adicionada.'); } catch (error) { $('#offer-error').textContent = error.message; button.disabled = false; } };
  document.querySelectorAll('[data-remove-offer]').forEach(b => b.onclick = async () => { if (!await confirmAction({ title: 'Excluir oferta?', message: 'Esta cotação será removida da carta.', label: 'Excluir oferta' })) return; try { await api(`/api/offers/${b.dataset.removeOffer}`, 'DELETE'); await refresh(); detail(id); } catch (e) { toast(e.message); } });
  if ($('#buy-one')) $('#buy-one').onclick = e => buyCard(id, e.target);
  document.querySelectorAll('[data-copy-entry]').forEach(b => b.onclick = () => copyDialog('entries', id, b.dataset.copyEntry));
  $('#delete-entry').onclick = async () => { if (!await confirmAction({ title: 'Excluir carta?', message: `“${entry.name}” será removida desta lista, junto com suas ofertas cadastradas. Esta ação não pode ser desfeita.`, label: 'Excluir carta' })) return; try { await api(`/api/entries/${id}`, 'DELETE'); $('#modal').close(); await refresh(); } catch (e) { toast(e.message); } };
}
function folderMatches(entry) {
  return folderFilter === 'all' || entry.folderId === folderFilter;
}
function activeList() { return view === 'event' ? 'buy' : view; }
function folderOptions(selected, list = activeList()) {
  return `<option value="">Nenhuma pasta</option>${folders.filter(f => f.list === list).map(f => `<option value="${esc(f.id)}" ${f.id === selected ? 'selected' : ''}>${esc(f.name)}</option>`).join('')}`;
}
function folderSection() {
  const list = view === 'event' ? 'buy' : view;
  const scoped = entries.filter(e => e.list === list);
  const listFolders = folders.filter(f => f.list === list);
  const count = id => scoped.filter(e => !id || e.folderId === id).reduce((sum, e) => sum + e.quantity, 0);
  const selected = folders.find(f => f.id === folderFilter);
  return `<section class="folder-section" aria-labelledby="folder-title"><div class="folder-heading"><div><h2 id="folder-title">Pastas / decks</h2><p>${folderGallery ? 'Escolha um deck para abrir suas cartas nesta aba.' : 'Seus planos organizados por deck, nesta aba.'}</p></div><button class="secondary" data-new-folder ${offline ? 'disabled' : ''}>＋ Nova pasta</button></div><div class="folder-navigation"><button type="button" data-folder-browse="all" class="folder-tile ${!folderGallery && folderFilter === 'all' ? 'selected' : ''}" aria-pressed="${!folderGallery && folderFilter === 'all'}"><span class="folder-symbol" aria-hidden="true">▥</span><span><b>Todas as cartas</b><small>${count()} cópia(s) nesta aba</small></span></button><button type="button" data-folder-browse="folders" class="folder-tile ${folderGallery || selected ? 'selected' : ''}" aria-pressed="${folderGallery}"><span class="folder-symbol" aria-hidden="true">▱</span><span><b>Pastas</b><small>${listFolders.length} ${listFolders.length === 1 ? 'deck organizado' : 'decks organizados'}</small></span></button></div>${folderGallery ? `<div class="deck-gallery">${listFolders.map(folder => `<article class="deck-tile"><button type="button" class="deck-open" data-folder="${esc(folder.id)}" aria-label="Abrir pasta ${esc(folder.name)}"><span class="deck-banner">${folder.banner?.image ? `<img src="${esc(folder.banner.image)}" alt="${esc(folder.banner.name)}" loading="lazy">` : '<span class="deck-placeholder" aria-hidden="true">✧</span>'}<span class="deck-count">${count(folder.id)} cópia(s)</span></span><span class="deck-info"><b>${esc(folder.name)}</b><small>${esc(labels[view])}</small>${folder.banner?.name ? `<small class="deck-banner-name">${esc(folder.banner.name)}</small>` : '<small class="deck-banner-name">Escolha uma carta para o banner</small>'}</span></button><div class="deck-actions"><button type="button" data-copy-folder="${esc(folder.id)}" ${offline ? 'disabled' : ''}>Adicionar a outra lista</button><button type="button" data-edit-folder="${esc(folder.id)}" ${offline ? 'disabled' : ''}>Editar pasta / banner</button><button type="button" class="danger" data-delete-folder="${esc(folder.id)}" ${offline ? 'disabled' : ''} aria-label="Excluir pasta ${esc(folder.name)}">Excluir</button></div></article>`).join('')}<button type="button" class="deck-tile deck-new" data-new-folder ${offline ? 'disabled' : ''}><span aria-hidden="true">＋</span><b>Nova pasta</b><small>Um novo espaço para seu deck</small></button></div>` : selected ? `<div class="folder-tools"><span>Pastas / <b>${esc(selected.name)}</b></span><button class="secondary" data-copy-folder="${esc(selected.id)}" ${offline ? 'disabled' : ''}>Adicionar a outra lista</button><button class="text-button" id="rename-folder" ${offline ? 'disabled' : ''}>Editar pasta / banner</button><button class="danger" id="delete-folder" ${offline ? 'disabled' : ''}>Excluir pasta</button></div>` : ''}</section>`;
}
function folderDialog(id) {
  const folder = folders.find(f => f.id === id);
  let banner = folder?.banner || null, timer, controller, revision = 0;
  const ownCards = [...new Map(entries.filter(e => e.image).map(e => [e.image, e])).values()];
  modal(`<h2>${folder ? 'Personalizar pasta' : 'Um espaço para seu deck.'}</h2><p class="muted">Escolha um nome e uma carta para destacar seu deck.</p><form id="folder-form"><label class="folder-name-label">Nome da pasta<input name="name" maxlength="80" required value="${esc(folder?.name || '')}" placeholder="Ex.: Krenko"></label><div id="folder-banner-preview" class="banner-preview" aria-live="polite"></div><div class="banner-search"><label for="folder-banner-query">Buscar carta para o banner</label><div><input id="folder-banner-query" placeholder="Ex.: Krenko, Jace, Animar..." autocomplete="off" aria-controls="folder-banner-results"><button type="button" class="secondary" id="folder-banner-search">Buscar Magic</button></div><p class="footnote">Sugestões com imagem ao digitar 2 letras. A escolha do banner não adiciona a carta à sua lista.</p></div><div id="folder-banner-results" aria-live="polite"></div>${ownCards.length ? '<details class="own-banner-cards"><summary>Escolher uma carta das minhas listas</summary><div id="own-banner-options"></div></details>' : ''}<p id="folder-error" class="error" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" id="cancel-folder">Cancelar</button><button class="primary">${folder ? 'Salvar pasta' : 'Criar pasta'}</button></div></form>`);
  const form = $('#folder-form'), results = $('#folder-banner-results'), input = $('#folder-banner-query');
  function paintPreview() {
    $('#folder-banner-preview').innerHTML = banner ? `<div class="banner-preview-art"><img src="${esc(banner.image)}" alt="${esc(banner.name)}"></div><div class="banner-preview-caption"><span><b>Banner escolhido</b><small>${esc(banner.name)}</small></span><button type="button" class="text-button" id="clear-folder-banner">Remover banner</button></div>` : '<div class="banner-preview-empty"><span aria-hidden="true">✧</span><p>Seu deck pode ter uma carta como capa.</p></div>';
    if ($('#clear-folder-banner')) $('#clear-folder-banner').onclick = () => { banner = null; paintPreview(); };
  }
  function paintChoices(cards, target) {
    target.innerHTML = cards.length ? `<div class="banner-card-options">${cards.map((card, i) => `<button type="button" data-banner-choice="${i}" aria-label="Usar ${esc(card.name)} como banner">${card.image ? `<img src="${esc(card.image)}" alt="" loading="lazy">` : '<span aria-hidden="true">✧</span>'}<span><b>${esc(card.name)}</b><small>${esc(card.set || '')}</small></span></button>`).join('')}</div>` : '<p class="footnote">Nenhuma carta encontrada. Tente outro trecho do nome em português ou inglês.</p>';
    target.querySelectorAll('[data-banner-choice]').forEach(button => button.onclick = () => {
      const card = cards[Number(button.dataset.bannerChoice)];
      if (!card.image) return;
      banner = { name: card.name, image: card.bannerImage || card.image, catalogId: card.catalogId || '' };
      paintPreview();
    });
  }
  function cancelSearch() { clearTimeout(timer); controller?.abort(); revision++; results.removeAttribute('aria-busy'); }
  async function search() {
    cancelSearch();
    const text = input.value.trim();
    if (text.length < 2) { results.textContent = 'Digite pelo menos 2 letras para buscar.'; return; }
    const current = revision; controller = new AbortController();
    results.textContent = 'Buscando cartas…'; results.setAttribute('aria-busy', 'true');
    try {
      const { cards } = await api(`/api/cards?q=${encodeURIComponent(text)}`, 'GET', undefined, controller.signal);
      if (current === revision && results.isConnected && $('#modal').open) paintChoices(cards, results);
    } catch (error) { if (error.name !== 'AbortError' && current === revision && results.isConnected) results.textContent = error.message; }
    finally { if (current === revision) results.removeAttribute('aria-busy'); }
  }
  paintPreview();
  if (ownCards.length) paintChoices(ownCards, $('#own-banner-options'));
  input.oninput = () => { cancelSearch(); if (input.value.trim().length < 2) { results.textContent = ''; return; } results.textContent = 'Preparando sugestões…'; timer = setTimeout(search, 400); };
  input.onkeydown = event => { if (event.key === 'Enter') { event.preventDefault(); search(); } };
  $('#folder-banner-search').onclick = search;
  $('#modal').addEventListener('close', cancelSearch, { once: true });
  $('#cancel-folder').onclick = () => $('#modal').close();
  form.elements.name.focus();
  form.onsubmit = async event => {
    event.preventDefault(); const button = $('button.primary', form); button.disabled = true;
    try {
      await api(folder ? `/api/folders/${folder.id}` : '/api/folders', folder ? 'PATCH' : 'POST', { name: form.elements.name.value, banner, list: folder?.list || activeList() });
      if (!folder) { folderFilter = 'all'; folderGallery = true; }
      $('#modal').close(); await refresh(); toast(folder ? 'Pasta atualizada.' : 'Pasta criada. Abra o deck para organizar suas cartas.');
    } catch (error) { if ($('#folder-error')) $('#folder-error').textContent = error.message; button.disabled = false; }
  };
}

function confirmAction({ title, message, label = 'Excluir' }) {
  const dialog = $('#confirm-dialog');
  if (dialog.open) return Promise.resolve(false);
  dialog.innerHTML = `<div class="confirm-symbol" aria-hidden="true">◇</div><h2 id="confirm-title">${esc(title)}</h2><p id="confirm-description">${esc(message)}</p><div class="dialog-actions"><button type="button" class="secondary" data-confirm-cancel>Cancelar</button><button type="button" class="primary" data-confirm-delete>${esc(label)}</button></div>`;
  dialog.returnValue = '';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'confirm'), { once: true });
    $('[data-confirm-cancel]', dialog).onclick = () => dialog.close('cancel');
    $('[data-confirm-delete]', dialog).onclick = () => dialog.close('confirm');
    dialog.showModal();
    $('[data-confirm-cancel]', dialog).focus();
  });
}
async function deleteFolder(id) {
  const folder = folders.find(f => f.id === id); if (!folder) return;
  if (!await confirmAction({ title: 'Excluir pasta?', message: `A pasta “${folder.name}” será excluída. Suas cartas e ofertas continuarão em “Todas as cartas”, em suas respectivas abas.`, label: 'Excluir pasta' })) return;
  try { await api(`/api/folders/${id}`, 'DELETE'); folderFilter = 'all'; await refresh(); toast('Pasta excluída. Suas cartas foram mantidas.'); }
  catch (error) { toast(error.message); }
}

window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
window.addEventListener('online', () => { if (user) refresh().catch(e => toast(e.message)); });
window.addEventListener('offline', () => { if (user) { offline = true; render(); } });
async function boot() {
  try { ({ user } = await api('/api/me')); if (user) await refresh(); else { sessionStorage.removeItem('grimorio-offline'); auth(); } }
  catch (error) { const saved = !error.status && sessionStorage.getItem('grimorio-offline'); if (saved) { ({ user, entries, offers, folders = [] } = JSON.parse(saved)); offline = true; render(); } else { auth(); const message = error.status ? error.message : 'Não foi possível conectar ao Grimório. Tente novamente em instantes.'; $('#auth-error').textContent = message; toast(message); } }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();

function copyDialog(kind, id, target) {
  const source = (kind === 'folders' ? folders : entries).find(item => item.id === id);
  if (!source) return;
  const destinations = ['buy', 'wish', 'collection'].filter(list => list !== source.list);
  modal(`<h2>Adicionar a outra lista</h2><p>“${esc(source.name)}” continuará na lista original. As ofertas cadastradas também serão copiadas.</p><form id="copy-form"><label>Lista de destino<select name="list">${destinations.map(list => '<option value="'+list+'">'+esc(labels[list])+'</option>').join('')}</select></label><label>Pasta de destino<select name="folderId"></select></label><label id="copy-new-folder">Nome da nova pasta<input name="newFolderName" maxlength="80" value="${esc(kind === 'folders' ? source.name : folders.find(f => f.id === source.folderId)?.name || '')}"></label>${kind === 'entries' ? '<label>Quantidade<input name="quantity" type="number" min="1" max="'+source.quantity+'" value="'+source.quantity+'" required></label>' : ''}<p class="error" id="copy-error" role="alert"></p><div class="dialog-actions"><button type="button" class="secondary" id="copy-cancel">Cancelar</button><button class="primary">Adicionar à lista</button></div></form>`);
  const form = $('#copy-form');
  function showName() { $('#copy-new-folder').hidden = form.elements.folderId.value !== '__new'; form.elements.newFolderName.required = !$('#copy-new-folder').hidden; }
  function options() { form.elements.folderId.innerHTML = folderOptions(null, form.elements.list.value) + '<option value="__new">Criar nova pasta…</option>'; if (kind === 'folders') form.elements.folderId.value = '__new'; showName(); }
  form.elements.list.value = target || destinations[0]; options();
  form.elements.list.onchange = options; form.elements.folderId.onchange = showName;
  $('#copy-cancel').onclick = () => $('#modal').close();
  form.onsubmit = async event => {
    event.preventDefault(); const button = $('button.primary', form); button.disabled = true;
    const data = { list: form.elements.list.value, quantity: Number(form.elements.quantity?.value) };
    if (form.elements.folderId.value === '__new') data.newFolderName = form.elements.newFolderName.value; else data.folderId = form.elements.folderId.value || null;
    try { await api('/api/'+kind+'/'+id+'/copy', 'POST', data); $('#modal').close(); await refresh(); toast('Adicionado à lista. O original foi mantido.'); }
    catch (error) { $('#copy-error').textContent = error.message; button.disabled = false; }
  };
}

function importDialog() {
  modal(`<h2>Traga suas cartas.</h2><p class="muted">Cole uma lista ou abra um arquivo exportado da LigaMagic, ManaBox ou Archidekt.</p><form id="import-form" class="transfer-form"><div class="form-grid"><label>Formato<select name="format"><option value="auto">Detectar automaticamente</option><option value="ligamagic">LigaMagic · texto de deck</option><option value="archidekt">Archidekt · texto com categorias</option><option value="manabox">ManaBox · CSV</option><option value="csv">CSV / TSV com cabeçalho</option><option value="text">Texto · quantidade e nome</option><option value="json">Grimório · JSON de cartas</option></select></label><label>Jogo<select name="game"><option>Magic</option><option>Pokémon</option><option>Yu-Gi-Oh!</option><option>Outros</option></select></label><label>Adicionar a<select name="list">${['buy', 'wish', 'collection'].map(list => '<option value="'+list+'">'+esc(labels[list])+'</option>').join('')}</select></label><label>Pasta de destino<select name="folderId"></select></label><label class="span-2" id="import-new-folder" hidden>Nome da nova pasta<input name="newFolderName" maxlength="80" placeholder="Ex.: Krenko"></label></div><label>Abrir arquivo<input id="import-file" type="file" accept=".txt,.csv,.tsv,.json,text/plain,text/csv,application/json"></label><label>Lista de cartas<textarea name="text" rows="8" maxlength="700000" spellcheck="false" placeholder="1x Krenko, Mob Boss (m13) 138 *F* {pt} [Comandante] ^Buy,#0066ff^" required></textarea></label><details class="transfer-help"><summary>Formatos e informações aceitas</summary><p>Texto: quantidade, nome, edição entre parênteses, número, *F* para foil, {pt} para idioma, [Categoria] e ^Etiqueta,#0066ff^ para color tag. *E* indica foil gravado.</p><p>CSV: cabeçalhos em português ou inglês; separador vírgula, ponto e vírgula ou tabulação. No ManaBox, use Exportar → CSV. No Archidekt, exporte como texto ou CSV. Na LigaMagic, copie a lista em texto com quantidade e nome.</p><p>Até 1000 registros por importação. As categorias ficam na carta. O destino escolhido vale para todas as cartas. Esta versão recebe arquivos e texto exportado; cole o conteúdo da lista em vez do endereço do site. Cartas Magic são consultadas no catálogo por nome exato em português ou inglês. Quando a lista não informa edição, uma edição de referência é indicada na prévia. Versões informadas são respeitadas.</p></details><label>Se uma carta igual já estiver no destino<select name="mode"><option value="separate">Manter como novo registro</option><option value="merge">Somar quantidades de registros iguais</option></select></label><p class="error" id="import-error" role="alert"></p><button class="secondary full" id="import-preview-button">Revisar importação</button><div id="import-preview" aria-live="polite"></div><label class="transfer-check" id="import-skip-label" hidden><input type="checkbox" name="skipInvalid">Importar apenas as linhas válidas e ignorar as inválidas</label><label class="transfer-check" id="import-catalog-skip-label" hidden><input type="checkbox" name="skipCatalog">Estou ciente de que as cartas sinalizadas serão importadas sem completar os dados do catálogo</label><button class="primary full" type="button" id="import-save" disabled>Confirmar importação</button></form>`);
  const form = $('#import-form'), result = $('#import-preview'), save = $('#import-save');
  let reviewed = null, batchId = null, revision = 0, reading = 0;
  form.elements.list.value = activeList();
  function reset() { revision++; reviewed = null; batchId = null; save.disabled = true; result.innerHTML = ''; $('#import-error').textContent = ''; $('#import-skip-label').hidden = true; form.elements.skipInvalid.checked = false; form.elements.skipCatalog.checked = false; $('#import-catalog-skip-label').hidden = true; }
  function showFolderName() { const show = form.elements.folderId.value === '__new'; $('#import-new-folder').hidden = !show; form.elements.newFolderName.required = show; }
  function destinations() { form.elements.folderId.innerHTML = folderOptions(null, form.elements.list.value) + '<option value="__new">Criar nova pasta…</option>'; showFolderName(); }
  destinations(); if (folderFilter !== 'all') form.elements.folderId.value = folderFilter;
  form.elements.list.onchange = destinations; form.elements.folderId.onchange = showFolderName;
  function canSave() { return !!reviewed?.cards.length && (!reviewed.errors.length || form.elements.skipInvalid.checked) && (!reviewed.cards.some(c => ['unresolved', 'unavailable', 'unsupported'].includes(c.catalogStatus)) || form.elements.skipCatalog.checked); }
  form.addEventListener('input', event => { if (['skipInvalid', 'skipCatalog'].includes(event.target.name)) save.disabled = !canSave(); else reset(); });
  form.addEventListener('change', event => { if (event.target.name && !['skipInvalid', 'skipCatalog'].includes(event.target.name)) reset(); });
  $('#import-file').onchange = async event => {
    reset(); const token = ++reading, file = event.target.files[0]; if (!file) return;
    if (file.size > 1000000) { $('#import-error').textContent = 'Use um arquivo de até 1 MB.'; return; }
    try { const text = await file.text(); if (token !== reading || !form.isConnected) return; form.elements.text.value = text.replace(/^\uFEFF/, ''); reset(); if (/\.json$/i.test(file.name)) form.elements.format.value = 'json'; else if (/\.(csv|tsv)$/i.test(file.name)) form.elements.format.value = 'csv'; }
    catch { $('#import-error').textContent = 'Não foi possível ler o arquivo.'; }
  };
  const payload = () => { const data = Object.fromEntries(new FormData(form)); if (data.folderId === '__new') delete data.folderId; else delete data.newFolderName; delete data.skipInvalid; return data; };
  form.onsubmit = async event => {
    event.preventDefault(); reset(); const current = revision, button = $('#import-preview-button'); button.disabled = true;
    try {
      const preview = await api('/api/import/preview', 'POST', payload()); if (current !== revision || !form.isConnected) return;
      for (let offset = 0; offset < preview.cards.length; offset += 8) {
        if (current !== revision || !form.isConnected) return;
        result.textContent = 'Buscando imagens e edições: ' + Math.min(offset + 8, preview.cards.length) + '/' + preview.cards.length + ' cartas…';
        const resolved = await api('/api/import/resolve', 'POST', { cards: preview.cards.slice(offset, offset + 8) });
        if (current !== revision || !form.isConnected) return;
        preview.cards.splice(offset, resolved.cards.length, ...resolved.cards);
      }
      reviewed = preview; batchId = crypto.randomUUID();
      result.innerHTML = `<div class="transfer-summary"><strong>${preview.cards.length} registro(s) · ${preview.copies} cópia(s)</strong><span>${preview.errors.length} linha(s) inválida(s)</span></div>${preview.warnings.map(w => '<p class="footnote">'+esc(w)+'</p>').join('')}<div class="import-card-list">${preview.cards.map(card => `<article class="import-card"><span class="import-quantity">${card.quantity}×</span><div>${card.image ? `<img class="import-art" src="${esc(card.image)}" alt="${esc(card.name)}" loading="lazy">` : ''}<b>${esc(card.name)}</b><small>${esc(card.set || 'Edição não informada')} · ${esc(card.language)} · ${esc(card.finish)} · ${esc(card.condition)}</small>${card.catalogMessage ? '<small class="catalog-resolution">'+esc(card.catalogMessage)+'</small>' : ''}${card.category ? '<small>Categoria: '+esc(card.category)+'</small>' : ''}${card.colorTags.length ? '<small>Etiquetas: '+card.colorTags.map(tag => esc(tag.label)+(tag.color ? ' ('+esc(tag.color)+')' : '')).join(' · ')+'</small>' : ''}</div><small>Linha ${card.line}</small></article>`).join('')}</div>${preview.errors.length ? '<div class="import-errors"><h3>Linhas para revisar</h3>'+preview.errors.map(error => '<p><b>Linha '+error.line+':</b> '+esc(error.message)+'<small>'+esc(error.raw)+'</small></p>').join('')+'</div>' : ''}`;
      $('#import-skip-label').hidden = !preview.errors.length; $('#import-catalog-skip-label').hidden = !preview.cards.some(c => ['unresolved', 'unavailable', 'unsupported'].includes(c.catalogStatus)); save.disabled = !canSave();
    } catch (error) { if (form.isConnected) $('#import-error').textContent = error.message; }
    finally { button.disabled = false; }
  };
  save.onclick = async () => {
    if (!reviewed || !batchId) return; save.disabled = true; $('#import-preview-button').disabled = true;
    try { const answer = await api('/api/import', 'POST', { ...payload(), batchId, resolvedCards: reviewed.cards, skipInvalid: form.elements.skipInvalid.checked }); $('#modal').close(); await refresh(); toast(answer.duplicate ? 'Esta importação já foi salva.' : `${answer.copies} cópia(s) importada(s).`); }
    catch (error) { if (form.isConnected) { $('#import-error').textContent = error.message; save.disabled = false; $('#import-preview-button').disabled = false; } }
  };
}
function exportDialog(selection = null) {
  modal(`<h2>Leve sua lista.</h2><p class="muted">Escolha o conteúdo e o formato. A prévia mostra exatamente o que será exportado.</p><div class="transfer-form"><label>Conteúdo<select id="export-scope">${selection ? '<option value="selection">Cartas selecionadas</option>' : ''}${folderFilter !== 'all' ? '<option value="folder">Pasta aberta nesta aba</option>' : ''}<option value="list">${esc(labels[activeList()])} completa</option><option value="all">Todas as minhas listas</option></select></label><label>Formato<select id="export-format"><option value="text">Texto detalhado · Archidekt</option><option value="simple">Texto simples · LigaMagic / colar</option><option value="csv">CSV · ManaBox / planilha</option><option value="json">JSON · backup Grimório</option></select></label><p id="export-note" class="footnote"></p><label>Prévia<textarea id="export-content" rows="9" readonly spellcheck="false"></textarea></label><p id="export-count" class="muted"></p><div class="dialog-actions transfer-actions"><button class="secondary" id="export-copy">Copiar texto</button><button class="primary" id="export-download">Baixar arquivo</button></div></div>`);
  let content = '', selected = [];
  function update() {
    const scope = $('#export-scope').value, format = $('#export-format').value;
    selected = entries.filter(e => scope === 'selection' ? selection?.has(e.id) : scope === 'all' || e.list === activeList() && (scope !== 'folder' || e.folderId === folderFilter));
    const ids = new Set(selected.map(e => e.id)), folderIds = new Set(selected.map(e => e.folderId));
    const chosenFolders = folders.filter(f => scope === 'all' || scope === 'list' && f.list === activeList() || scope === 'folder' && f.id === folderFilter || folderIds.has(f.id));
    content = exportList(selected, format, { folders: chosenFolders, ...(format === 'json' ? { offers: offers.filter(o => ids.has(o.entryId)) } : {}) });
    $('#export-content').value = content; $('#export-count').textContent = `${selected.length} registro(s) · ${selected.reduce((sum, e) => sum + e.quantity, 0)} cópia(s)`;
    $('#export-note').textContent = { simple: 'Inclui somente quantidade e nome. Use texto detalhado, CSV ou JSON para guardar as versões.', text: 'Preserva edição, número, foil, idioma, estado, categoria e color tags. Idioma e estado usam a extensão {valor}; outros serviços podem exigir remover esses campos.', csv: 'CSV com colunas ManaBox e metadados adicionais. O aplicativo de destino pode solicitar o mapeamento das colunas. Valores que parecem fórmulas são protegidos.', json: 'Preserva cartas, pastas e ofertas do conteúdo escolhido. A importação JSON desta versão restaura somente as cartas no destino selecionado.' }[format];
    $('#export-copy').disabled = $('#export-download').disabled = !selected.length;
  }
  $('#export-scope').onchange = update; $('#export-format').onchange = update; update();
  $('#export-copy').onclick = async () => { try { await navigator.clipboard.writeText(content); toast('Lista copiada.'); } catch { $('#export-content').select(); toast('Selecione e copie o texto da prévia.'); } };
  $('#export-download').onclick = () => { const format = $('#export-format').value, ext = format === 'csv' ? 'csv' : format === 'json' ? 'json' : 'txt'; const blob = new Blob([content], { type: format === 'csv' ? 'text/csv;charset=utf-8' : format === 'json' ? 'application/json' : 'text/plain;charset=utf-8' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'grimorio-'+$('#export-scope').value+'.'+ext; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
}

function clearSelection() { selectedIds.clear(); selectionMode=false; }
function selectionControl(entry) {
  return selectionMode ? `<label class="card-check"><input type="checkbox" data-select-card="${esc(entry.id)}" aria-label="Selecionar ${esc(entry.name)}" ${selectedIds.has(entry.id)?'checked':''}><span aria-hidden="true">✓</span></label>` : '';
}
function selectionBar() {
  return selectionMode?`<div class="selection-toolbar" role="region" aria-label="Ações para cartas selecionadas"><span role="status"><b>${selectedIds.size}</b> selecionada(s)</span><button type="button" class="text-button" id="select-all">Selecionar visíveis</button><button type="button" class="primary" id="selection-actions" ${!selectedIds.size?'disabled':''}>Organizar</button><button type="button" class="secondary" id="selection-export" ${!selectedIds.size?'disabled':''}>Exportar</button><button type="button" class="text-button" id="selection-exit" aria-label="Sair da seleção">×</button></div>`:'';
}
function bindSelection(items) {
  const area=$('.cards'); if(!area)return;
  const visible=new Set(items.map(e=>e.id));
  $('#selection-toggle').onclick=()=>{if(selectionMode)clearSelection();else selectionMode=true;render();};
  function toggle(id) {selectionMode=true;if(selectedIds.has(id))selectedIds.delete(id);else if(selectedIds.size<200)selectedIds.add(id);else toast('Selecione no máximo 200 cartas por vez.');render();}
  area.addEventListener('click',event=>{
    const row=event.target.closest('[data-entry-id]');if(!row)return;
    if(Date.now()<suppressCardClickUntil){event.preventDefault();event.stopImmediatePropagation();return;}
    if(selectionMode||event.ctrlKey||event.metaKey){event.preventDefault();event.stopImmediatePropagation();toggle(row.dataset.entryId);const checkbox=document.querySelector('[data-select-card="'+row.dataset.entryId+'"]');if(event.detail===0)checkbox?.focus();}
  },true);
  if(!offline) bindLongPress(area, id => { suppressCardClickUntil=Date.now()+800; toggle(id); navigator.vibrate?.(25); }, () => selectionMode);
  if(!selectionMode)return;
  $('#select-all').onclick=()=>{selectedIds=new Set([...visible].slice(0,200));if(visible.size>200)toast('Selecionadas as primeiras 200 cartas visíveis.');render();};
  $('#selection-exit').onclick=()=>{clearSelection();render();};
  $('#selection-actions').onclick=bulkDialog;
  $('#selection-export').onclick=()=>exportDialog(new Set(selectedIds));
}
function bulkDialog() {
  const ids=[...selectedIds], cards=entries.filter(e=>selectedIds.has(e.id));if(!cards.length)return;
  const source=cards[0].list, copies=cards.reduce((sum,e)=>sum+e.quantity,0);
  modal(`<h2>Um plano para ${cards.length} cartas.</h2><p class="muted">${copies} cópia(s) selecionada(s). Escolha o que fazer com elas.</p><form id="bulk-form" class="transfer-form"><label>Ação<select name="action"><option value="folder">Organizar em uma pasta</option><option value="catalog">Completar imagens e edições</option><option value="copy">Copiar para outra lista</option><option value="move">Mover para outra lista</option>${source!=='collection'?'<option value="buy">Marcar todas como compradas</option>':''}<option value="delete">Excluir cartas selecionadas</option></select></label><label id="bulk-list-label">Lista de destino<select name="list">${['buy','wish','collection'].filter(list=>list!==source).map(list=>'<option value="'+list+'">'+esc(labels[list])+'</option>').join('')}</select></label><label id="bulk-folder-label">Pasta de destino<select name="folderId"></select></label><label id="bulk-new-label" hidden>Nome da nova pasta<input name="newFolderName" maxlength="80" placeholder="Ex.: Krenko"></label><p class="footnote" id="bulk-explanation"></p><p class="error" id="bulk-error" role="alert"></p><div class="dialog-actions transfer-actions"><button type="button" class="secondary" id="bulk-cancel">Cancelar</button><button class="primary">Aplicar às selecionadas</button></div></form>`);
  const form=$('#bulk-form');
  function newFolder(){const show=form.elements.folderId.value==='__new'&&form.elements.action.value!=='delete';$('#bulk-new-label').hidden=!show;form.elements.newFolderName.required=show;}
  function destinations(){const action=form.elements.action.value,list=action==='folder'?source:action==='buy'?'collection':form.elements.list.value;$('#bulk-list-label').hidden=!['copy','move'].includes(action);$('#bulk-folder-label').hidden=['delete','catalog'].includes(action);form.elements.folderId.innerHTML=folderOptions(null,list)+'<option value="__new">Criar nova pasta…</option>';newFolder();$('#bulk-explanation').textContent={catalog:'Consulta o catálogo para preencher dados ausentes. Edições informadas serão respeitadas; versões sem edição serão marcadas como referência.',folder:'Altera somente a pasta das cartas nesta aba.',copy:'Mantém as cartas e ofertas originais e cria cópias no destino.',move:'Transfere as cartas e suas ofertas para a lista e pasta escolhidas.',buy:'Move todas as '+copies+' cópias selecionadas para a coleção, com suas ofertas.',delete:'Exclui os '+cards.length+' registros e suas ofertas. Você confirmará antes de concluir.'}[action];}
  form.elements.action.onchange=destinations;form.elements.list.onchange=destinations;form.elements.folderId.onchange=newFolder;destinations();
  $('#bulk-cancel').onclick=()=>$('#modal').close();
  form.onsubmit=async event=>{
    event.preventDefault();const button=$('button.primary',form);button.disabled=true;
    const action=form.elements.action.value;
    if(action==='delete'&&!await confirmAction({title:'Excluir '+cards.length+' cartas?',message:'Serão excluídas '+copies+' cópias selecionadas e suas ofertas. Esta ação não pode ser desfeita.',label:'Excluir selecionadas'})){button.disabled=false;return;}
    const data={ids,action,list:form.elements.list.value};
    if(action!=='delete'){if(form.elements.folderId.value==='__new')data.newFolderName=form.elements.newFolderName.value;else data.folderId=form.elements.folderId.value||null;}
    try{await api('/api/entries/bulk','POST',data);$('#modal').close();clearSelection();await refresh();toast('Ação aplicada a '+cards.length+' cartas.');}
    catch(error){if(form.isConnected){$('#bulk-error').textContent=error.message;button.disabled=false;}}
  };
}
document.addEventListener('keydown',event=>{if(event.key==='Escape'&&selectionMode&&!$('#modal').open&&!$('#confirm-dialog').open){clearSelection();render();}});
