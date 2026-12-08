const $ = (s, parent = document) => parent.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const symbols = { buy: '▤', wish: '♡', collection: '▥', event: '✧' };
let user, entries = [], offers = [], view = 'buy', query = '', game = 'all', order = 'priority', offline = false, installPrompt;
let authMode = 'login';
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
  let items = entries.filter(e => e.list === (view === 'event' ? 'buy' : view) && folderMatches(e) && (game === 'all' || e.game === game) && `${e.name} ${e.set} ${e.notes}`.toLowerCase().includes(query.toLowerCase()));
  items.sort((a, b) => order === 'name' ? a.name.localeCompare(b.name) : order === 'price' ? (stats(a).min?.price ?? Infinity) - (stats(b).min?.price ?? Infinity) : ({ high: 0, normal: 1, low: 2 }[a.priority] - { high: 0, normal: 1, low: 2 }[b.priority]));
  $('#app').innerHTML = `<div class="app-layout ${view === 'event' ? 'event-mode' : ''}"><aside class="sidebar"><a class="brand" href="/">✧ <span>grimório<span class="brand-dot">.</span></span></a><div class="workspace"><span class="workspace-icon">G</span><div>Meu espaço<small>Seu universo de cartas</small></div></div><div class="nav-label">ORGANIZAR</div><nav>${Object.entries(labels).map(([id, label]) => `<button class="nav-button ${view === id ? 'active' : ''}" data-view="${id}"><span>${symbols[id]}</span>${label}${id !== 'event' ? `<small>${entries.filter(e => e.list === id).reduce((s, e) => s + e.quantity, 0)}</small>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="mobile-tip"><span>◇</span><b>Sua lista vai com você</b><p>Abra no celular e adicione à tela inicial para ter o Grimório sempre à mão.</p><button id="install" class="text-button">Como instalar</button></div><div class="profile"><span class="avatar">${esc(user.name[0].toUpperCase())}</span><div>${esc(user.name)}<small>Conta pessoal</small></div><button id="logout" title="Sair da conta" aria-label="Sair da conta">⏻</button></div></div></aside><main class="main"><header class="topbar"><span>Meu espaço <span class="crumb">/</span> ${labels[view]}</span><div><span class="desktop muted">Feito para quem joga.</span><button id="export" class="text-button">Exportar</button></div></header><div class="content">${offline ? '<div class="offline" role="status">Você está offline. Exibindo a última lista salva nesta sessão; reconecte para fazer alterações.</div>' : ''}<div class="page-heading"><div><div class="eyebrow">${view === 'event' ? 'LEVE SÓ O QUE IMPORTA' : 'CADA CARTA, UM NOVO PLANO'}</div><h1>${labels[view]}<span class="title-dot">.</span></h1><p>${{ buy: 'Seu próximo upgrade começa com uma lista bem organizada.', wish: 'Guarde os próximos achados que merecem um lugar no seu deck.', collection: 'Todas as cartas que já fazem parte da sua história.', event: 'Veja suas cartas em grade e marque as compras durante o evento.' }[view]}</p></div><button class="primary" id="add" ${offline ? 'disabled' : ''}>＋ Adicionar carta</button></div><section class="stats"><article><span>${{ buy: 'Cartas para comprar', wish: 'Cartas desejadas', collection: 'Cartas na coleção' }[activeList()]} <span>▤</span></span><strong>${buy.reduce((s, e) => s + e.quantity, 0)}<small>cópias</small></strong><p>${buy.length} cartas diferentes na lista</p></article><article><span>Menores preços <span>◇</span></span><strong>${money(total)}</strong><p>${priced.length}/${buy.length} cartas com ofertas · sem frete</p></article><article><span>Economia nas ofertas <span>✧</span></span><strong class="lime">${money(savings)}</strong><p>Comparado à média das ofertas cadastradas</p></article></section>${view === 'event' ? '<div class="event-banner"><span>✧</span><div><b>Pronto para a próxima mesa.</b><p>Ao comprar, marque uma cópia. Ela entra na coleção e sai da lista.</p></div></div>' : '<div class="notice"><span>ⓘ</span><p><b>Preços brasileiros, com fonte.</b> Registre ofertas da LigaMagic e de lojas. Menor preço e média consideram apenas essas ofertas, por versão, idioma e estado. Integração automática ainda não configurada.</p></div>'}${folderSection()}<section class="list-section" ${folderGallery ? 'hidden' : ''}><div class="list-toolbar"><div class="tabs">${[['all', 'Todos os jogos'], ['Magic', 'Magic'], ['Pokémon', 'Pokémon'], ['Yu-Gi-Oh!', 'Yu-Gi-Oh!'], ['Outros', 'Outros']].map(([id, name]) => `<button data-game="${id}" class="${game === id ? 'selected' : ''}">${name}</button>`).join('')}</div><div class="filters"><label class="search"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg></span><input id="filter" aria-label="Buscar nas suas cartas" placeholder="Buscar na lista..." value="${esc(query)}"></label><select id="sort" aria-label="Ordenar lista"><option value="priority" ${order === 'priority' ? 'selected' : ''}>Prioridade</option><option value="name" ${order === 'name' ? 'selected' : ''}>Nome</option><option value="price" ${order === 'price' ? 'selected' : ''}>Menor preço</option></select></div></div><div class="list-caption"><span>${items.length} ${items.length === 1 ? 'carta' : 'cartas'}</span><span>Ofertas em BRL · frete não incluído</span></div><div class="cards ${view === 'event' ? 'event-grid' : ''}">${items.length ? items.map(card).join('') : `<div class="empty"><div>✧</div><h2>${entries.some(e => e.list === (view === 'event' ? 'buy' : view)) ? 'Nenhuma carta por aqui.' : 'Seu próximo achado começa aqui.'}</h2><p>${query || game !== 'all' ? 'Tente outro filtro ou uma nova busca.' : 'Busque no catálogo Magic ou cadastre uma carta de qualquer TCG.'}</p><button class="secondary" id="empty-add" ${offline ? 'disabled' : ''}>Adicionar minha primeira carta</button></div>`}</div></section><footer>grimório. <span>Organize sua coleção. Aproveite o jogo.</span><span>Primeira versão · preços inseridos por você</span></footer></div></main><nav class="bottom-nav">${Object.entries(labels).map(([id, label]) => `<button data-view="${id}" class="${view === id ? 'active' : ''}"><span>${symbols[id]}</span>${id === 'collection' ? 'Coleção' : id === 'buy' ? 'Compras' : id === 'event' ? 'Evento' : label}</button>`).join('')}</nav></div>`;
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; folderFilter = 'all'; folderGallery = false; render(); });
  document.querySelectorAll('[data-game]').forEach(b => b.onclick = () => { game = b.dataset.game; render(); });
  $('#filter').oninput = e => { const position = e.target.selectionStart; query = e.target.value; render(); $('#filter').focus(); $('#filter').setSelectionRange(position, position); };
  $('#sort').onchange = e => { order = e.target.value; render(); };
  document.querySelectorAll('[data-folder]').forEach(button => button.onclick = () => { folderFilter = button.dataset.folder; folderGallery = false; render(); });
  document.querySelectorAll('[data-folder-browse]').forEach(button => button.onclick = () => { folderFilter = 'all'; folderGallery = button.dataset.folderBrowse === 'folders'; render(); });
  document.querySelectorAll('[data-new-folder]').forEach(button => button.onclick = () => folderDialog());
  document.querySelectorAll('[data-edit-folder]').forEach(button => button.onclick = () => folderDialog(button.dataset.editFolder));
  document.querySelectorAll('[data-delete-folder]').forEach(button => button.onclick = () => deleteFolder(button.dataset.deleteFolder));
  if ($('#rename-folder')) $('#rename-folder').onclick = () => folderDialog(folderFilter);
  if ($('#delete-folder')) $('#delete-folder').onclick = () => deleteFolder(folderFilter);
  $('#add').onclick = addDialog; if ($('#empty-add')) $('#empty-add').onclick = addDialog;
  $('#logout').onclick = async () => { try { await api('/api/logout', 'POST', {}); sessionStorage.removeItem('grimorio-offline'); user = null; entries = []; offers = []; folders = []; folderFilter = 'all'; folderGallery = false; auth(); } catch (e) { toast(e.message); } };
  $('#install').onclick = async () => { if (installPrompt) { await installPrompt.prompt(); installPrompt = null; } else toast('No Android: menu do navegador → Instalar app. No iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Requer HTTPS fora de localhost.'); };
  $('#export').onclick = () => { const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), entries, offers, folders }, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'grimorio-listas.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  document.querySelectorAll('[data-copy-folder]').forEach(b => b.onclick = () => copyDialog('folders', b.dataset.copyFolder));
  document.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => detail(b.dataset.detail));
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => buyCard(b.dataset.buy, b));
}
function card(e) {
  if (view === 'event') return eventCard(e);
  const p = stats(e);
  return `<article class="card-row"><button class="card-main" data-detail="${e.id}"><div class="card-art ${e.game === 'Pokémon' ? 'electric' : e.game === 'Yu-Gi-Oh!' ? 'violet' : ''}">${e.image ? `<img src="${esc(e.image)}" alt="" loading="lazy">` : '<span>✧</span>'}</div><div class="card-info"><div class="card-game">${esc(e.game)} ${e.priority === 'high' ? '<span class="priority">Prioridade alta</span>' : ''}</div><h3>${esc(e.name)}</h3><p>${esc(e.set || 'Edição não informada')}</p><div class="chips"><span>${esc(e.condition)}</span><span>${esc(e.language)}</span><span>${esc(e.finish)}</span><span>${e.quantity}×</span>${e.folderId ? `<span class="folder-chip">${esc(folders.find(f => f.id === e.folderId)?.name || 'Sem pasta')}</span>` : ''}</div></div></button><div class="price-info"><small>Menor oferta cadastrada</small><strong>${p.min ? money(p.min.price) : 'Sem cotação'}</strong><span>${p.min ? esc(p.min.store) : 'Adicione uma oferta'}</span>${p.avg !== null ? `<small>Média: ${money(p.avg)} · ${p.list.length} oferta(s)</small>` : ''}${e.target !== null ? `<small>Alvo: ${money(e.target)} ${p.min && p.min.price <= e.target ? '· Dentro do alvo' : ''}</small>` : ''}</div><div class="card-actions">${view === 'event' ? `<button class="primary" data-buy="${e.id}" ${offline ? 'disabled' : ''}>✓ Comprei 1</button>` : `<button class="secondary" data-detail="${e.id}">Ver detalhes</button>`}</div></article>`;
}
function eventCard(e) {
  const p = stats(e);
  const folder = folders.find(f => f.id === e.folderId);
  const max = p.list.length ? p.list[p.list.length - 1].price : null;
  return `<article class="event-card"><div class="event-card-meta"><span class="event-quantity">${e.quantity}× <small>para comprar</small></span><span>${esc(e.language)} · ${esc(e.condition)}</span></div><button type="button" class="event-card-name" data-detail="${e.id}"><h3>${esc(e.name)}</h3><span>${esc(e.set || 'Edição não informada')}</span></button><div class="event-card-tags"><span>${esc(e.game)}</span><span>${esc(e.finish)}</span>${e.priority === 'high' ? '<span class="event-priority">Prioridade alta</span>' : ''}${folder ? '<span>' + esc(folder.name) + '</span>' : ''}</div><button type="button" class="event-card-image" data-detail="${e.id}" aria-label="Ver detalhes de ${esc(e.name)}">${e.image ? '<img src="' + esc(e.image) + '" alt="' + esc(e.name) + '" loading="lazy">' : '<span class="event-image-placeholder"><span aria-hidden="true">✧</span><small>Imagem não disponível</small></span>'}</button><div class="event-card-prices">${p.min ? '<dl><div><dt>Menor</dt><dd class="lime">' + money(p.min.price) + '</dd></div><div><dt>Média</dt><dd>' + money(p.avg) + '</dd></div><div><dt>Maior</dt><dd>' + money(max) + '</dd></div></dl><p class="event-store">' + esc(p.min.store) + '</p><p class="event-price-source">Ofertas cadastradas · sem frete</p>' : '<p class="event-no-price">Sem cotação cadastrada</p><p class="event-price-source">Consulte ou adicione uma oferta nos detalhes.</p>'}${e.target !== null && e.target !== undefined ? '<p class="event-target">Preço alvo: ' + money(e.target) + '</p>' : ''}</div><div class="event-card-actions"><button type="button" class="secondary" data-detail="${e.id}">Ver detalhes</button><button type="button" class="primary" data-buy="${e.id}" ${offline ? 'disabled' : ''}>✓ Comprei 1</button></div></article>`;
}
function modal(html) { $('#modal').innerHTML = `<div class="dialog-head"><a class="mini-brand">✧ grimório.</a><button id="close-modal" aria-label="Fechar janela">×</button></div>${html}`; $('#close-modal').onclick = () => $('#modal').close(); if (!$('#modal').open) $('#modal').showModal(); }
function addDialog() {
  modal(`<h2>Uma nova carta no radar.</h2><p class="muted">Busque uma edição de Magic ou cadastre qualquer TCG.</p><form id="catalog-form" class="catalog-search"><input id="catalog-query" placeholder="Buscar carta: ex. Krenko" minlength="2" aria-label="Buscar carta Magic" aria-controls="catalog-results" aria-describedby="catalog-help" autocomplete="off" required><button class="secondary">Buscar Magic</button></form><p id="catalog-help" class="footnote">Digite pelo menos 2 letras para ver sugestões com imagem. Use Tab e Enter para escolher uma edição. Catálogo Magic: Scryfall.</p><div id="catalog-results" aria-live="polite" aria-atomic="true"></div><form id="entry-form"><label class="entry-folder-label">Pasta / deck<select name="folderId">${folderOptions(folderFilter === 'all' ? null : folderFilter)}</select></label><details id="entry-fields" class="entry-fields"><summary><span class="disclosure-chevron" aria-hidden="true"></span><span>Preencher ou ajustar informações da carta<small>Nome, jogo, edição, quantidade e demais detalhes</small></span></summary><div class="form-grid"><label class="span-2">Nome da carta<input name="name" required maxlength="200" autocomplete="off" aria-controls="catalog-results" placeholder="Digite para buscar uma carta Magic"></label><label>Jogo<select name="game"><option>Magic</option><option>Pokémon</option><option>Yu-Gi-Oh!</option><option>Outros</option></select></label><label>Adicionar a<select name="list"><option value="buy">Lista de compras</option><option value="wish">Wishlist</option><option value="collection">Coleção</option></select></label><label class="span-2">Edição / número<input name="set" maxlength="200" placeholder="Ex.: Dominaria United · 1"></label><label>Quantidade<input name="quantity" type="number" min="1" max="9999" value="1" required></label><label>Preço alvo unitário (R$)<input name="target" type="number" min="0" max="1000000" step="0.01" placeholder="Opcional"></label><label>Idioma<input name="language" value="Qualquer" maxlength="30"></label><label>Estado<select name="condition"><option>NM</option><option>SP</option><option>MP</option><option>HP</option><option>Danificada</option></select></label><label>Acabamento<select name="finish"><option>Normal</option><option>Foil</option></select></label><label>Prioridade<select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="low">Baixa</option></select></label><label class="span-2">Anotações<textarea name="notes" maxlength="500" placeholder="Deck, loja ou evento em que procurar..."></textarea></label></div></details><p class="error" id="form-error" role="alert"></p><button class="primary full">Salvar carta</button></form>`);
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
    results.innerHTML = cards.length ? '<ul class="catalog-suggestions" aria-label="Sugestões de cartas Magic">' + cards.map((c, i) =>
      '<li><button type="button" data-result="' + i + '">' +
      (c.image ? '<img src="' + esc(c.image) + '" alt="' + esc(c.name) + '" loading="lazy">' : '<span class="catalog-placeholder" aria-hidden="true">✧</span>') +
      '<span><b>' + esc(c.name) + '</b><small>' + esc(c.set) + ' · ' + esc(c.language) + '</small></span><span class="catalog-pick">Selecionar</span></button></li>'
    ).join('') + '</ul>' : '<p class="footnote">Nenhuma carta encontrada. Tente o nome em inglês, refine a pesquisa ou cadastre manualmente.</p>';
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
  modal(`<div class="detail-heading">${entry.image ? `<img class="detail-card-image" src="${esc(entry.image)}" alt="${esc(entry.name)}">` : ''}<div class="eyebrow">${esc(entry.game)}</div><h2>${esc(entry.name)}</h2><p>${esc(entry.set)} · ${esc(entry.language)} · ${esc(entry.condition)} · ${esc(entry.finish)} · ${entry.quantity} cópia(s)</p>${entry.notes ? `<p>${esc(entry.notes)}</p>` : ''}</div><div class="detail-stats"><div><small>Menor oferta</small><strong>${p.min ? money(p.min.price) : '—'}</strong></div><div><small>Média das ofertas</small><strong>${p.avg !== null ? money(p.avg) : '—'}</strong></div></div><p class="footnote">Valores unitários, sem frete. A média é das ofertas abaixo, não de todo o mercado. Consulte estoque e preço na loja antes de comprar.</p><button type="button" class="secondary" id="detail-search" ${offline ? 'disabled' : ''}>Pesquisar outra carta</button><form id="assign-folder" class="assign-folder"><label>Pasta / deck<select name="folderId" ${offline ? 'disabled' : ''}>${folderOptions(entry.folderId, entry.list)}</select></label><button class="secondary" ${offline ? 'disabled' : ''}>Salvar pasta</button></form><h3 class="offers-heading">Onde encontrar</h3><div class="offers">${p.list.length ? p.list.map(o => `<article><div><b>${esc(o.store)}</b><small>${esc(o.city || 'Local não informado')} · ${o.stock} em estoque</small><small>Inserida por você · ${new Date(o.checkedAt).toLocaleString('pt-BR')}</small>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Abrir oferta</a>` : ''}</div><strong>${money(o.price)}</strong><button data-remove-offer="${o.id}" aria-label="Excluir oferta de ${esc(o.store)}" ${offline ? 'disabled' : ''}>×</button></article>`).join('') : '<p class="muted">Nenhuma cotação. Adicione ofertas para comparar.</p>'}</div><details ${!p.list.length ? 'open' : ''}><summary>Adicionar oferta de loja</summary><form id="offer-form"><p class="footnote">Cadastre uma oferta para esta edição, idioma, estado e acabamento.</p><div class="form-grid"><label>Loja<input name="store" required maxlength="200" placeholder="Ex.: nome da loja, não da carta" aria-describedby="store-help"><small id="store-help">Nome da loja que vende esta carta. Para buscar cartas, use “Pesquisar outra carta”.</small></label><label>Cidade / evento<input name="city" maxlength="200" placeholder="São Paulo / online"></label><label>Preço unitário (R$)<input name="price" type="number" min="0" max="1000000" step="0.01" required></label><label>Estoque<input name="stock" type="number" min="1" max="9999" value="1" required></label><label class="span-2">Link da oferta<input name="url" type="url" placeholder="https://..." maxlength="2000"></label></div><p class="error" id="offer-error" role="alert"></p><button class="secondary full" ${offline ? 'disabled' : ''}>Salvar oferta</button></form></details><div class="detail-actions">${entry.list !== 'collection' ? `<button class="primary" id="buy-one" ${offline ? 'disabled' : ''}>✓ Comprei uma cópia</button>` : ''}${['buy', 'wish', 'collection'].filter(list => list !== entry.list).map(list => `<button class="secondary" data-copy-entry="${list}" ${offline ? 'disabled' : ''}>Adicionar a ${esc(labels[list])}</button>`).join('')}<button class="danger" id="delete-entry" ${offline ? 'disabled' : ''}>Excluir carta</button></div>`);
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
    target.innerHTML = cards.length ? `<div class="banner-card-options">${cards.map((card, i) => `<button type="button" data-banner-choice="${i}" aria-label="Usar ${esc(card.name)} como banner">${card.image ? `<img src="${esc(card.image)}" alt="" loading="lazy">` : '<span aria-hidden="true">✧</span>'}<span><b>${esc(card.name)}</b><small>${esc(card.set || '')}</small></span></button>`).join('')}</div>` : '<p class="footnote">Nenhuma carta encontrada. Tente o nome em inglês.</p>';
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
