const $ = (s, parent = document) => parent.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n);
const symbols = { buy: '▤', wish: '♡', collection: '▥', event: '✧' };
let user, entries = [], offers = [], view = 'buy', query = '', game = 'all', order = 'priority', offline = false, installPrompt;
let authMode = 'login';
const labels = { buy: 'Lista de compras', wish: 'Wishlist', collection: 'Minha coleção', event: 'Modo evento' };
const toast = message => { $('#toast').textContent = message; $('#toast').classList.add('visible'); setTimeout(() => $('#toast').classList.remove('visible'), 4500); };
async function api(url, method = 'GET', data, signal) {
  const response = await fetch(url, { method, signal, credentials: 'same-origin', headers: method === 'GET' ? {} : { 'Content-Type': 'application/json' }, ...(data === undefined ? {} : { body: JSON.stringify(data) }) });
  const json = await response.json();
  if (!response.ok) { if (response.status === 401 && user) { sessionStorage.removeItem('grimorio-offline'); user = null; auth(); } throw new Error(json.error); }
  return json;
}
function snapshot() { sessionStorage.setItem('grimorio-offline', JSON.stringify({ user, entries, offers, at: new Date().toISOString() })); }
async function refresh() { const data = await api('/api/data'); entries = data.entries; offers = data.offers; offline = false; snapshot(); render(); }
function stats(entry) {
  const list = offers.filter(o => o.entryId === entry.id && o.stock > 0).sort((a, b) => a.price - b.price);
  return { list, min: list[0], avg: list.length ? list.reduce((s, o) => s + o.price, 0) / list.length : null };
}
function auth() {
  $('#app').innerHTML = `<main class="auth-layout"><section class="auth-story"><a class="brand" href="/">✧ <span>grimório<span class="brand-dot">.</span></span></a><div><div class="eyebrow">SEU PRÓXIMO DRAW COMEÇA AQUI</div><h1>Menos procura.<br>Mais <em>jogo.</em></h1><p>Da wishlist à pasta de trocas. Todas as suas cartas, planos e melhores achados em um só lugar.</p><div class="fan"><div>✧<small>COLECIONE</small></div><div>◇<small>DESCUBRA</small></div><div>✳<small>JOGUE</small></div></div></div><p class="footnote">MAGIC · POKÉMON · YU-GI-OH! · E MAIS</p></section><section class="auth-panel"><div class="auth-box"><span class="tag">SEU INVENTÁRIO, ORGANIZADO</span><h2>${authMode === 'login' ? 'Bem-vindo de volta.' : 'Abra seu grimório.'}</h2><p>${authMode === 'login' ? 'Entre para preparar sua próxima visita à loja.' : 'Crie sua conta e comece pela próxima carta.'}</p><form id="auth-form">${authMode === 'register' ? '<label>Seu nome<input name="name" autocomplete="name" maxlength="80" required></label>' : ''}<label>E-mail<input name="email" type="email" autocomplete="email" required></label><label>Senha<input name="password" type="password" minlength="10" maxlength="128" autocomplete="${authMode === 'login' ? 'current-password' : 'new-password'}" required placeholder="Pelo menos 10 caracteres"></label><p id="auth-error" class="error" role="alert"></p><button class="primary full">${authMode === 'login' ? 'Entrar na minha conta' : 'Criar minha conta'}</button></form><p class="auth-switch">${authMode === 'login' ? 'Ainda não tem conta?' : 'Já tem uma conta?'} <button class="text-button" id="auth-switch">${authMode === 'login' ? 'Criar conta' : 'Entrar'}</button></p><div class="auth-note">◇ Seus dados são salvos no servidor deste projeto.</div></div></section></main>`;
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
  const buy = entries.filter(e => e.list === 'buy');
  const priced = buy.filter(e => stats(e).min);
  const total = priced.reduce((s, e) => s + stats(e).min.price * e.quantity, 0);
  const savings = priced.reduce((s, e) => { const p = stats(e); return s + (p.avg - p.min.price) * e.quantity; }, 0);
  let items = entries.filter(e => e.list === (view === 'event' ? 'buy' : view) && (game === 'all' || e.game === game) && `${e.name} ${e.set} ${e.notes}`.toLowerCase().includes(query.toLowerCase()));
  items.sort((a, b) => order === 'name' ? a.name.localeCompare(b.name) : order === 'price' ? (stats(a).min?.price ?? Infinity) - (stats(b).min?.price ?? Infinity) : ({ high: 0, normal: 1, low: 2 }[a.priority] - { high: 0, normal: 1, low: 2 }[b.priority]));
  $('#app').innerHTML = `<div class="app-layout ${view === 'event' ? 'event-mode' : ''}"><aside class="sidebar"><a class="brand" href="/">✧ <span>grimório<span class="brand-dot">.</span></span></a><div class="workspace"><span class="workspace-icon">G</span><div>Meu espaço<small>Seu universo de cartas</small></div></div><div class="nav-label">ORGANIZAR</div><nav>${Object.entries(labels).map(([id, label]) => `<button class="nav-button ${view === id ? 'active' : ''}" data-view="${id}"><span>${symbols[id]}</span>${label}${id !== 'event' ? `<small>${entries.filter(e => e.list === id).reduce((s, e) => s + e.quantity, 0)}</small>` : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div class="mobile-tip"><span>◇</span><b>Sua lista vai com você</b><p>Abra no celular e adicione à tela inicial para ter o Grimório sempre à mão.</p><button id="install" class="text-button">Como instalar</button></div><div class="profile"><span class="avatar">${esc(user.name[0].toUpperCase())}</span><div>${esc(user.name)}<small>Conta pessoal</small></div><button id="logout" title="Sair da conta" aria-label="Sair da conta">⏻</button></div></div></aside><main class="main"><header class="topbar"><span>Meu espaço <span class="crumb">/</span> ${labels[view]}</span><div><span class="desktop muted">Feito para quem joga.</span><button id="export" class="text-button">Exportar</button></div></header><div class="content">${offline ? '<div class="offline" role="status">Você está offline. Exibindo a última lista salva nesta sessão; reconecte para fazer alterações.</div>' : ''}<div class="page-heading"><div><div class="eyebrow">${view === 'event' ? 'LEVE SÓ O QUE IMPORTA' : 'CADA CARTA, UM NOVO PLANO'}</div><h1>${labels[view]}<span class="title-dot">.</span></h1><p>${{ buy: 'Seu próximo upgrade começa com uma lista bem organizada.', wish: 'Guarde os próximos achados que merecem um lugar no seu deck.', collection: 'Todas as cartas que já fazem parte da sua história.', event: 'Lista direta, letras maiores e foco no que falta comprar.' }[view]}</p></div><button class="primary" id="add" ${offline ? 'disabled' : ''}>＋ Adicionar carta</button></div><section class="stats"><article><span>Cartas para comprar <span>▤</span></span><strong>${buy.reduce((s, e) => s + e.quantity, 0)}<small>cópias</small></strong><p>${buy.length} cartas diferentes na lista</p></article><article><span>Menores preços <span>◇</span></span><strong>${money(total)}</strong><p>${priced.length}/${buy.length} cartas com ofertas · sem frete</p></article><article><span>Economia nas ofertas <span>✧</span></span><strong class="lime">${money(savings)}</strong><p>Comparado à média das ofertas cadastradas</p></article></section>${view === 'event' ? '<div class="event-banner"><span>✧</span><div><b>Pronto para a próxima mesa.</b><p>Ao comprar, marque uma cópia. Ela entra na coleção e sai da lista.</p></div></div>' : '<div class="notice"><span>ⓘ</span><p><b>Preços brasileiros, com fonte.</b> Registre ofertas da LigaMagic e de lojas. Menor preço e média consideram apenas essas ofertas, por versão, idioma e estado. Integração automática ainda não configurada.</p></div>'}<section class="list-section"><div class="list-toolbar"><div class="tabs">${[['all', 'Todos os jogos'], ['Magic', 'Magic'], ['Pokémon', 'Pokémon'], ['Yu-Gi-Oh!', 'Yu-Gi-Oh!'], ['Outros', 'Outros']].map(([id, name]) => `<button data-game="${id}" class="${game === id ? 'selected' : ''}">${name}</button>`).join('')}</div><div class="filters"><label class="search"><span aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"></circle><path d="m16 16 4.5 4.5"></path></svg></span><input id="filter" aria-label="Buscar nas suas cartas" placeholder="Buscar na lista..." value="${esc(query)}"></label><select id="sort" aria-label="Ordenar lista"><option value="priority" ${order === 'priority' ? 'selected' : ''}>Prioridade</option><option value="name" ${order === 'name' ? 'selected' : ''}>Nome</option><option value="price" ${order === 'price' ? 'selected' : ''}>Menor preço</option></select></div></div><div class="list-caption"><span>${items.length} ${items.length === 1 ? 'carta' : 'cartas'}</span><span>Ofertas em BRL · frete não incluído</span></div><div class="cards">${items.length ? items.map(card).join('') : `<div class="empty"><div>✧</div><h2>${entries.some(e => e.list === (view === 'event' ? 'buy' : view)) ? 'Nenhuma carta por aqui.' : 'Seu próximo achado começa aqui.'}</h2><p>${query || game !== 'all' ? 'Tente outro filtro ou uma nova busca.' : 'Busque no catálogo Magic ou cadastre uma carta de qualquer TCG.'}</p><button class="secondary" id="empty-add" ${offline ? 'disabled' : ''}>Adicionar minha primeira carta</button></div>`}</div></section><footer>grimório. <span>Organize sua coleção. Aproveite o jogo.</span><span>Primeira versão · preços inseridos por você</span></footer></div></main><nav class="bottom-nav">${Object.entries(labels).map(([id, label]) => `<button data-view="${id}" class="${view === id ? 'active' : ''}"><span>${symbols[id]}</span>${id === 'collection' ? 'Coleção' : id === 'buy' ? 'Compras' : id === 'event' ? 'Evento' : label}</button>`).join('')}</nav></div>`;
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => { view = b.dataset.view; render(); });
  document.querySelectorAll('[data-game]').forEach(b => b.onclick = () => { game = b.dataset.game; render(); });
  $('#filter').oninput = e => { const position = e.target.selectionStart; query = e.target.value; render(); $('#filter').focus(); $('#filter').setSelectionRange(position, position); };
  $('#sort').onchange = e => { order = e.target.value; render(); };
  $('#add').onclick = addDialog; if ($('#empty-add')) $('#empty-add').onclick = addDialog;
  $('#logout').onclick = async () => { try { await api('/api/logout', 'POST', {}); sessionStorage.removeItem('grimorio-offline'); user = null; entries = []; offers = []; auth(); } catch (e) { toast(e.message); } };
  $('#install').onclick = async () => { if (installPrompt) { await installPrompt.prompt(); installPrompt = null; } else toast('No Android: menu do navegador → Instalar app. No iPhone: Safari → Compartilhar → Adicionar à Tela de Início. Requer HTTPS fora de localhost.'); };
  $('#export').onclick = () => { const blob = new Blob([JSON.stringify({ exportedAt: new Date().toISOString(), entries, offers }, null, 2)], { type: 'application/json' }); const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'grimorio-listas.json'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  document.querySelectorAll('[data-detail]').forEach(b => b.onclick = () => detail(b.dataset.detail));
  document.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => buyCard(b.dataset.buy, b));
}
function card(e) {
  const p = stats(e);
  return `<article class="card-row"><button class="card-main" data-detail="${e.id}"><div class="card-art ${e.game === 'Pokémon' ? 'electric' : e.game === 'Yu-Gi-Oh!' ? 'violet' : ''}">${e.image ? `<img src="${esc(e.image)}" alt="" loading="lazy">` : '<span>✧</span>'}</div><div class="card-info"><div class="card-game">${esc(e.game)} ${e.priority === 'high' ? '<span class="priority">Prioridade alta</span>' : ''}</div><h3>${esc(e.name)}</h3><p>${esc(e.set || 'Edição não informada')}</p><div class="chips"><span>${esc(e.condition)}</span><span>${esc(e.language)}</span><span>${esc(e.finish)}</span><span>${e.quantity}×</span></div></div></button><div class="price-info"><small>Menor oferta cadastrada</small><strong>${p.min ? money(p.min.price) : 'Sem cotação'}</strong><span>${p.min ? esc(p.min.store) : 'Adicione uma oferta'}</span>${p.avg !== null ? `<small>Média: ${money(p.avg)} · ${p.list.length} oferta(s)</small>` : ''}${e.target !== null ? `<small>Alvo: ${money(e.target)} ${p.min && p.min.price <= e.target ? '· Dentro do alvo' : ''}</small>` : ''}</div><div class="card-actions">${view === 'event' ? `<button class="primary" data-buy="${e.id}" ${offline ? 'disabled' : ''}>✓ Comprei 1</button>` : `<button class="secondary" data-detail="${e.id}">Ver detalhes</button>`}</div></article>`;
}
function modal(html) { $('#modal').innerHTML = `<div class="dialog-head"><a class="mini-brand">✧ grimório.</a><button id="close-modal" aria-label="Fechar janela">×</button></div>${html}`; $('#close-modal').onclick = () => $('#modal').close(); if (!$('#modal').open) $('#modal').showModal(); }
function addDialog() {
  modal(`<h2>Uma nova carta no radar.</h2><p class="muted">Busque uma edição de Magic ou cadastre qualquer TCG.</p><form id="catalog-form" class="catalog-search"><input id="catalog-query" placeholder="Buscar carta: ex. Krenko" minlength="2" aria-label="Buscar carta Magic" aria-controls="catalog-results" aria-describedby="catalog-help" autocomplete="off" required><button class="secondary">Buscar Magic</button></form><p id="catalog-help" class="footnote">Digite pelo menos 2 letras para ver sugestões com imagem. Use Tab e Enter para escolher uma edição. Catálogo Magic: Scryfall.</p><div id="catalog-results" aria-live="polite" aria-atomic="true"></div><form id="entry-form"><details id="entry-fields" class="entry-fields"><summary><span class="disclosure-chevron" aria-hidden="true"></span><span>Preencher ou ajustar informações da carta<small>Nome, jogo, edição, quantidade e demais detalhes</small></span></summary><div class="form-grid"><label class="span-2">Nome da carta<input name="name" required maxlength="200" autocomplete="off" aria-controls="catalog-results" placeholder="Digite para buscar uma carta Magic"></label><label>Jogo<select name="game"><option>Magic</option><option>Pokémon</option><option>Yu-Gi-Oh!</option><option>Outros</option></select></label><label>Adicionar a<select name="list"><option value="buy">Lista de compras</option><option value="wish">Wishlist</option><option value="collection">Coleção</option></select></label><label class="span-2">Edição / número<input name="set" maxlength="200" placeholder="Ex.: Dominaria United · 1"></label><label>Quantidade<input name="quantity" type="number" min="1" max="9999" value="1" required></label><label>Preço alvo unitário (R$)<input name="target" type="number" min="0" max="1000000" step="0.01" placeholder="Opcional"></label><label>Idioma<input name="language" value="Qualquer" maxlength="30"></label><label>Estado<select name="condition"><option>NM</option><option>SP</option><option>MP</option><option>HP</option><option>Danificada</option></select></label><label>Acabamento<select name="finish"><option>Normal</option><option>Foil</option></select></label><label>Prioridade<select name="priority"><option value="normal">Normal</option><option value="high">Alta</option><option value="low">Baixa</option></select></label><label class="span-2">Anotações<textarea name="notes" maxlength="500" placeholder="Deck, loja ou evento em que procurar..."></textarea></label></div></details><p class="error" id="form-error" role="alert"></p><button class="primary full">Salvar carta</button></form>`);
  const form = $('#entry-form'); form.elements.list.value = view === 'event' ? 'buy' : view;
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
  modal(`<div class="detail-heading">${entry.image ? `<img class="detail-card-image" src="${esc(entry.image)}" alt="${esc(entry.name)}">` : ''}<div class="eyebrow">${esc(entry.game)}</div><h2>${esc(entry.name)}</h2><p>${esc(entry.set)} · ${esc(entry.language)} · ${esc(entry.condition)} · ${esc(entry.finish)} · ${entry.quantity} cópia(s)</p>${entry.notes ? `<p>${esc(entry.notes)}</p>` : ''}</div><div class="detail-stats"><div><small>Menor oferta</small><strong>${p.min ? money(p.min.price) : '—'}</strong></div><div><small>Média das ofertas</small><strong>${p.avg !== null ? money(p.avg) : '—'}</strong></div></div><p class="footnote">Valores unitários, sem frete. A média é das ofertas abaixo, não de todo o mercado. Consulte estoque e preço na loja antes de comprar.</p><button type="button" class="secondary" id="detail-search" ${offline ? 'disabled' : ''}>Pesquisar outra carta</button><h3 class="offers-heading">Onde encontrar</h3><div class="offers">${p.list.length ? p.list.map(o => `<article><div><b>${esc(o.store)}</b><small>${esc(o.city || 'Local não informado')} · ${o.stock} em estoque</small><small>Inserida por você · ${new Date(o.checkedAt).toLocaleString('pt-BR')}</small>${o.url ? `<a href="${esc(o.url)}" target="_blank" rel="noopener noreferrer">Abrir oferta</a>` : ''}</div><strong>${money(o.price)}</strong><button data-remove-offer="${o.id}" aria-label="Excluir oferta de ${esc(o.store)}" ${offline ? 'disabled' : ''}>×</button></article>`).join('') : '<p class="muted">Nenhuma cotação. Adicione ofertas para comparar.</p>'}</div><details ${!p.list.length ? 'open' : ''}><summary>Adicionar oferta de loja</summary><form id="offer-form"><p class="footnote">Cadastre uma oferta para esta edição, idioma, estado e acabamento.</p><div class="form-grid"><label>Loja<input name="store" required maxlength="200" placeholder="Ex.: nome da loja, não da carta" aria-describedby="store-help"><small id="store-help">Nome da loja que vende esta carta. Para buscar cartas, use “Pesquisar outra carta”.</small></label><label>Cidade / evento<input name="city" maxlength="200" placeholder="São Paulo / online"></label><label>Preço unitário (R$)<input name="price" type="number" min="0" max="1000000" step="0.01" required></label><label>Estoque<input name="stock" type="number" min="1" max="9999" value="1" required></label><label class="span-2">Link da oferta<input name="url" type="url" placeholder="https://..." maxlength="2000"></label></div><p class="error" id="offer-error" role="alert"></p><button class="secondary full" ${offline ? 'disabled' : ''}>Salvar oferta</button></form></details><div class="detail-actions">${entry.list !== 'collection' ? `<button class="primary" id="buy-one" ${offline ? 'disabled' : ''}>✓ Comprei uma cópia</button>` : ''}<button class="secondary" id="move" ${offline ? 'disabled' : ''}>${entry.list === 'wish' ? 'Mover para compras' : 'Mover para wishlist'}</button><button class="danger" id="delete-entry" ${offline ? 'disabled' : ''}>Excluir carta</button></div>`);
  $('#detail-search').onclick = addDialog;
  $('#offer-form').onsubmit = async e => { e.preventDefault(); const button = $('button', e.target); button.disabled = true; const data = Object.fromEntries(new FormData(e.target)); try { await api(`/api/entries/${id}/offers`, 'POST', { ...data, price: Number(data.price), stock: Number(data.stock) }); await refresh(); detail(id); toast('Oferta adicionada.'); } catch (error) { $('#offer-error').textContent = error.message; button.disabled = false; } };
  document.querySelectorAll('[data-remove-offer]').forEach(b => b.onclick = async () => { try { await api(`/api/offers/${b.dataset.removeOffer}`, 'DELETE'); await refresh(); detail(id); } catch (e) { toast(e.message); } });
  if ($('#buy-one')) $('#buy-one').onclick = e => buyCard(id, e.target);
  $('#move').onclick = async () => { try { await api(`/api/entries/${id}`, 'PATCH', { list: entry.list === 'wish' ? 'buy' : 'wish' }); $('#modal').close(); await refresh(); } catch (e) { toast(e.message); } };
  $('#delete-entry').onclick = async () => { if (!confirm(`Excluir ${entry.name} e suas ofertas?`)) return; try { await api(`/api/entries/${id}`, 'DELETE'); $('#modal').close(); await refresh(); } catch (e) { toast(e.message); } };
}
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installPrompt = e; });
window.addEventListener('online', () => { if (user) refresh().catch(e => toast(e.message)); });
window.addEventListener('offline', () => { if (user) { offline = true; render(); } });
async function boot() {
  try { ({ user } = await api('/api/me')); if (user) await refresh(); else { sessionStorage.removeItem('grimorio-offline'); auth(); } }
  catch { const saved = sessionStorage.getItem('grimorio-offline'); if (saved) { ({ user, entries, offers } = JSON.parse(saved)); offline = true; render(); } else { auth(); toast('Servidor indisponível. Verifique sua conexão.'); } }
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}
boot();
