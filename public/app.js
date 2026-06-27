'use strict';

const API_BASE = '/api';
let DATA = null;
const state = {
  date: '',
  group: '',
  tag: '',
  q: '',
};
const chatIndex = {};
const cardIndex = {};
const noteIndex = {};
const addedSet = new Set();

init();

async function init() {
  try {
    const res = await fetch(`${API_BASE}/data`);
    DATA = await res.json();
  } catch (e) {
    document.getElementById('app').innerHTML =
      '<p style="padding:40px;color:#888">无法连接本地服务，请确认 Astro 正在运行。</p>';
    return;
  }
  if (DATA.error) {
    document.getElementById('app').innerHTML =
      '<pre style="padding:40px;color:#c00;white-space:pre-wrap">' + esc(DATA.error) + '</pre>';
    return;
  }

  (DATA.chats || []).forEach((c) => (chatIndex[c.id] = c));
  (DATA.cards || []).forEach((c) => (cardIndex[c.id] = c));
  (DATA.notes || []).forEach((n) => (noteIndex[n.id] = n));
  (DATA.addedActions || []).forEach((t) => addedSet.add(String(t).trim()));

  if (DATA.dates.length) {
    state.date = DATA.dates[0];
    document.getElementById('dateFilter').value = state.date;
  }

  buildFilters();
  document.getElementById('dateFilter').value = state.date;
  bindEvents();
  render();

  document.getElementById('footInfo').textContent =
    `共 ${DATA.cards.length} 张主题卡片 · ${DATA.intel.length} 份每日情报 · ${DATA.chats.length} 个聊天存档 · 数据生成于 ${fmtTime(DATA.generatedAt)}`;
}

function buildFilters() {
  const dateSel = document.getElementById('dateFilter');
  dateSel.innerHTML =
    '<option value="">📅 全部日期</option>' +
    DATA.dates.map((d) => `<option value="${d}">${d}</option>`).join('');

  const groupSel = document.getElementById('groupFilter');
  groupSel.innerHTML =
    '<option value="">👥 全部范围</option>' +
    DATA.groups.map((g) => `<option value="${esc(g)}">${esc(shorten(g, 18))}</option>`).join('');

  const tagBar = document.getElementById('tagBar');
  tagBar.innerHTML =
    `<span class="tag${state.tag === '' ? ' on' : ''}" data-tag="">全部标签</span>` +
    DATA.tags.map((t) => `<span class="tag" data-tag="${esc(t)}">#${esc(t)}</span>`).join('');
}

function bindEvents() {
  document.getElementById('dateFilter').addEventListener('change', (e) => {
    state.date = e.target.value;
    render();
  });
  document.getElementById('groupFilter').addEventListener('change', (e) => {
    state.group = e.target.value;
    render();
  });
  document.getElementById('searchInput').addEventListener('input', debounce((e) => {
    state.q = e.target.value.trim();
    render();
  }, 160));
  document.getElementById('tagBar').addEventListener('click', (e) => {
    const t = e.target.closest('.tag');
    if (!t) return;
    state.tag = t.dataset.tag;
    document.querySelectorAll('.tag').forEach((el) => el.classList.toggle('on', el.dataset.tag === state.tag));
    render();
  });

  document.getElementById('drawerClose').addEventListener('click', closeDrawer);
  document.getElementById('drawerMask').addEventListener('click', closeDrawer);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDrawer(); });
}

function cardMatches(c) {
  const q = normalizeSearchText(state.q);
  if (state.date && c.date !== state.date) return false;
  if (state.group && !String(c.group).includes(state.group)) return false;
  if (state.tag && !c.tags.includes(state.tag)) return false;
  if (q) {
    const hay = (c.title + ' ' + c.oneLine + ' ' + c.tags.join(' ') + ' ' +
      c.actions.map((a) => a.text).join(' ')).toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

function visibleCards() { return (DATA.cards || []).filter(cardMatches); }

function currentIntel() {
  let list = DATA.intel || [];
  if (state.date) list = list.filter((i) => i.date === state.date);
  if (state.group) list = list.filter((i) => i.groups.some((g) => g.includes(state.group)) || i.groups.length === 0);
  return list[0] || (state.date ? null : (DATA.intel || [])[0]);
}

function render() {
  renderOverview();
  renderSearchResults();
  renderCards();
  renderActions();
}

function renderOverview() {
  const box = document.getElementById('overview');
  const intel = currentIntel();
  if (!intel) {
    box.innerHTML = `<h2>📌 今日主线</h2><p class="empty-line">该筛选条件下没有每日情报汇总。</p>`;
    return;
  }
  const lines = intel.mainLines.length
    ? `<ul class="lines">${intel.mainLines.map((l) => `<li>${linkify(esc(l))}</li>`).join('')}</ul>`
    : `<p class="empty-line">这份情报未提取到主线条目。</p>`;
  box.innerHTML =
    `<h2>📌 主线速览 · <span class="sub" style="display:inline">${esc(intel.title)}</span></h2>` +
    lines +
    `<p class="empty-line" style="cursor:pointer;color:var(--accent)" data-open-intel="${esc(intel.id)}">查看完整情报 →</p>`;
  box.querySelector('[data-open-intel]')?.addEventListener('click', () => openIntel(intel.id));
  box.querySelectorAll('.wikilink').forEach(bindWikilink);
}

function renderSearchResults() {
  const box = document.getElementById('searchResults');
  if (!box) return;
  const q = normalizeSearchText(state.q);
  if (!q) {
    box.classList.add('hidden');
    box.innerHTML = '';
    return;
  }

  const results = searchMatches(q).slice(0, 24);
  const total = results.length;
  box.classList.remove('hidden');
  box.innerHTML =
    `<div class="search-head">
      <div>
        <h2>🔎 搜索结果 <span class="count">${total}</span></h2>
        <p class="sub">支持正文、发言人、标题、时间和标签</p>
      </div>
      <button class="search-reset" id="clearSearchBtn" type="button">清空</button>
    </div>` +
    (results.length
      ? `<ul class="search-list">` + results.map(searchResultHTML).join('') + `</ul>`
      : `<p class="empty-line">没有找到匹配内容，试试换个关键词。</p>`);

  box.querySelector('#clearSearchBtn')?.addEventListener('click', () => {
    state.q = '';
    const input = document.getElementById('searchInput');
    if (input) input.value = '';
    render();
  });
  box.querySelectorAll('[data-search-target]').forEach((el) => {
    el.addEventListener('click', () => openSearchTarget(JSON.parse(el.dataset.searchTarget)));
  });
}

function renderCards() {
  const grid = document.getElementById('cards');
  const empty = document.getElementById('empty');
  const cards = visibleCards();
  empty.classList.toggle('hidden', cards.length > 0);
  grid.innerHTML = cards.map(cardHTML).join('');
  grid.querySelectorAll('.card').forEach((el) => {
    el.addEventListener('click', () => openCard(el.dataset.id));
  });
}

function searchMatches(q) {
  const items = (DATA.searchIndex || [])
    .map((item) => {
      const score = scoreSearchItem(item, q);
      if (!score) return null;
      return {
        ...item,
        score,
        snippet: makeSnippet(item.snippetText || '', q),
      };
    })
    .filter(Boolean);

  items.sort((a, b) => b.score - a.score || String(b.date).localeCompare(String(a.date)));
  return items.filter(searchFilterMatches);
}

function scoreSearchItem(item, q) {
  const hay = normalizeSearchText(item.searchText || '');
  const parts = normalizeSearchText(q).split(/\s+/).filter(Boolean);
  if (!parts.length) return 0;
  if (!parts.every((part) => hay.includes(part))) return 0;

  let score = parts.length * 10;
  const text = normalizeSearchText((item.title || '') + ' ' + (item.group || '') + ' ' + (item.sender || '') + ' ' + (item.date || '') + ' ' + (item.time || ''));
  if (text.includes(q)) score += 30;
  if ((item.tags || []).some((t) => normalizeSearchText(t).includes(q))) score += 20;
  if ((item.kind || '') === 'chat-message') score += 8;
  return score;
}

function searchFilterMatches(item) {
  if (state.date && item.date !== state.date) return false;
  if (state.group) {
    const group = String(item.group || '');
    if (item.kind === 'chat-message') {
      if (!group.includes(state.group)) return false;
    } else if (!group.includes(state.group)) {
      return false;
    }
  }
  if (state.tag && item.kind !== 'chat-message') {
    if (!((item.tags || []).includes(state.tag))) return false;
  }
  return true;
}

function searchResultHTML(item) {
  const kindLabel = {
    'chat-message': '消息',
    card: '卡片',
    intel: '情报',
    note: '文档',
  }[item.kind] || item.kind;
  const meta = [item.group, item.date, item.time].filter(Boolean).join(' · ');
  const target = escapeAttr(JSON.stringify({
    kind: item.kind,
    id: item.id,
    chatId: item.chatId || '',
    messageIndex: item.messageIndex ?? null,
  }));
  return `
    <li class="search-item" data-search-target="${target}">
      <div class="search-item-top">
        <span class="search-kind">${esc(kindLabel)}</span>
        <strong>${esc(item.title || item.sender || item.id)}</strong>
      </div>
      <div class="search-item-meta">${esc(meta)}</div>
      <div class="search-item-snippet">${hl(esc(item.snippet || ''), normalizeSearchText(state.q))}</div>
    </li>`;
}

function openSearchTarget(target) {
  if (!target) return;
  if (target.kind === 'chat-message') {
    openChat(target.chatId, target.messageIndex);
    return;
  }
  if (target.kind === 'card') return openCard(target.id);
  if (target.kind === 'intel') return openIntel(target.id);
  if (target.kind === 'note') return openNote(target.id);
}

function cardHTML(c) {
  const statusClass = c.status ? 's-' + c.status : '';
  const badges = [];
  if (c.status) badges.push(`<span class="badge ${c.status}">${statusLabel(c.status)}</span>`);
  if (c.importance === 'high') badges.push(`<span class="badge imp-high">重要</span>`);
  const tags = c.tags.slice(0, 4).map((t) => `<span class="chip">#${esc(t)}</span>`).join('');
  return `
    <article class="card ${statusClass}" data-id="${esc(c.id)}">
      <div class="card-top">${badges.join('')}</div>
      <h3>${esc(c.title)}</h3>
      <p class="oneline">${esc(shorten(c.oneLine, 120))}</p>
      <div class="card-foot">${tags}<span class="date">${esc(c.date)}</span></div>
    </article>`;
}

function renderActions() {
  const box = document.getElementById('actions');
  const items = [];
  visibleCards().forEach((c) => {
    c.actions.forEach((a, i) => items.push({ ...a, cardId: c.id, key: c.id + '#' + i }));
  });
  const doneCount = items.filter((i) => readDone(i.key)).length;

  if (!items.length) {
    box.innerHTML = `<h2>✅ 值得立刻行动</h2><p class="empty-line" style="margin-top:12px;color:var(--ink-faint)">当前筛选下没有行动项。</p>`;
    return;
  }
  box.innerHTML =
    `<h2>✅ 值得立刻行动 <span class="count">${doneCount}/${items.length}</span></h2>` +
    `<ul class="action-list">` +
    items.map((it) => {
      const done = readDone(it.key);
      const card = cardIndex[it.cardId];
      const added = addedSet.has(it.text.trim());
      const btn = added
        ? `<button class="add-btn added" disabled>✓ 已在待办</button>`
        : `<button class="add-btn" data-text="${esc(it.text)}" data-card="${esc(it.cardId)}">⊕ 设为下一步</button>`;
      return `<li class="action-item ${done ? 'done' : ''}">
        <input type="checkbox" data-key="${esc(it.key)}" ${done ? 'checked' : ''} />
        <div class="action-body">
          <span>${esc(it.text)}</span>
          <div class="action-actions">
            <span class="src" data-card="${esc(it.cardId)}">↳ ${esc(shorten(card ? card.title : '', 22))}</span>
            ${btn}
          </div>
        </div>
      </li>`;
    }).join('') +
    `</ul>` +
    `<p class="todo-hint">写回到 <b>07_actions/${esc(DATA.todoFile || '待办')}</b> · 刷新即生效</p>`;

  box.querySelectorAll('input[type=checkbox]').forEach((cb) => {
    cb.addEventListener('change', () => { writeDone(cb.dataset.key, cb.checked); renderActions(); });
  });
  box.querySelectorAll('.src').forEach((s) => {
    s.addEventListener('click', () => openCard(s.dataset.card));
  });
  box.querySelectorAll('.add-btn:not(.added)').forEach((b) => {
    b.addEventListener('click', () => addAction(b.dataset.text, b.dataset.card, b));
  });
}

async function addAction(text, cardId, btn) {
  if (btn) { btn.disabled = true; btn.textContent = '写入中…'; }
  try {
    const r = await fetch(`${API_BASE}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, cardId }),
    });
    const j = await r.json();
    if (j.ok) {
      addedSet.add(String(text).trim());
      if (btn) { btn.textContent = j.duplicate ? '✓ 已在待办' : '✓ 已加入'; btn.classList.add('added'); }
      return true;
    }
    if (btn) { btn.textContent = '失败：' + (j.error || ''); btn.disabled = false; }
  } catch (e) {
    if (btn) { btn.textContent = '失败，重试'; btn.disabled = false; }
  }
  return false;
}

function openDrawer() {
  document.getElementById('drawer').classList.remove('hidden');
  document.getElementById('drawerMask').classList.remove('hidden');
}
function closeDrawer() {
  document.getElementById('drawer').classList.add('hidden');
  document.getElementById('drawerMask').classList.add('hidden');
  document.getElementById('chatSearch').classList.add('hidden');
}

function openCard(id) {
  const c = cardIndex[id];
  if (!c) return;
  setDrawerHead(c.title, `${esc(c.group)} · ${c.date}`);
  document.getElementById('chatSearch').classList.add('hidden');
  const order = c.sectionOrder.length ? c.sectionOrder : Object.keys(c.sections);
  let html = `<div class="detail">`;
  const pending = c.actions.filter((a) => !addedSet.has(a.text.trim()));
  if (c.actions.length) {
    html += `<div class="detail-toolbar">` +
      (pending.length
        ? `<button class="add-btn big" id="cardAddAll" data-id="${esc(c.id)}">⊕ 把本卡 ${pending.length} 条行动设为下一步</button>`
        : `<button class="add-btn big added" disabled>✓ 本卡行动已全部加入待办</button>`) +
      `</div>`;
  }
  for (const title of order) {
    const body = c.sections[title];
    if (!body) continue;
    html += `<div class="section-title">${esc(title)}</div><div class="md">${renderMarkdown(body)}</div>`;
  }
  html += `</div>`;
  const body = document.getElementById('chatBody');
  body.innerHTML = html;
  body.scrollTop = 0;
  body.querySelectorAll('.wikilink').forEach(bindWikilink);
  const addAll = body.querySelector('#cardAddAll');
  if (addAll) addAll.addEventListener('click', async () => {
    addAll.disabled = true; addAll.textContent = '写入中…';
    let n = 0;
    for (const a of c.actions) { if (!addedSet.has(a.text.trim())) { if (await addAction(a.text, c.id, null)) n++; } }
    addAll.textContent = `✓ 已加入 ${n} 条`; addAll.classList.add('added');
    renderActions();
  });
  openDrawer();
}

function openIntel(id) {
  const it = DATA.intel.find((i) => i.id === id);
  if (!it) return;
  setDrawerHead(it.title, it.groups.join(' / ') + ' · ' + it.date);
  document.getElementById('chatSearch').classList.add('hidden');
  const order = it.sectionOrder.length ? it.sectionOrder : Object.keys(it.sections);
  let html = `<div class="detail">`;
  for (const title of order) {
    const body = it.sections[title];
    if (!body) continue;
    html += `<div class="section-title">${esc(title)}</div><div class="md">${renderMarkdown(body)}</div>`;
  }
  html += `</div>`;
  const body = document.getElementById('chatBody');
  body.innerHTML = html;
  body.scrollTop = 0;
  body.querySelectorAll('.wikilink').forEach(bindWikilink);
  openDrawer();
}

function openChat(id, focusIndex = null) {
  const chat = chatIndex[id];
  if (!chat) return;
  setDrawerHead(chat.group, `${chat.date} · 共 ${chat.count} 条消息`);
  const searchBox = document.getElementById('chatSearch');
  searchBox.classList.remove('hidden');
  searchBox.value = '';
  renderChat(chat, '', focusIndex);
  searchBox.oninput = debounce(() => renderChat(chat, searchBox.value.trim(), null), 140);
  openDrawer();
}

function renderChat(chat, q, focusIndex) {
  const body = document.getElementById('chatBody');
  const targetIndex = focusIndex == null ? null : Number(focusIndex);
  const query = normalizeSearchText(q);
  const msgs = chat.messages.filter((m) => {
    if (!query) return true;
    return ((m.sender || '') + (m.text || '') + (m.reply ? m.reply.text : '')).toLowerCase().includes(query);
  });
  if (!msgs.length) {
    body.innerHTML = `<p class="chat-empty">没有匹配 “${esc(q)}” 的消息。</p>`;
    return;
  }
  let html = '';
  let lastHour = '';
  for (const m of msgs) {
    const realIndex = chat.messages.indexOf(m);
    if (m.kind === 'system') { html += `<div class="sys-line"><span>${linkSafe(m.text)}</span></div>`; continue; }
    if (m.kind === 'notice') { html += `<div class="sys-line"><span>${linkSafe(m.text)}</span></div>`; continue; }

    const hour = (m.time || '').slice(0, 2);
    if (hour && hour !== lastHour) { html += `<div class="day-sep"><span>${esc(m.time.slice(0,2))}:00</span></div>`; lastHour = hour; }

    html += msgHTML(m, query, realIndex, targetIndex !== null && realIndex === targetIndex);
  }
  body.innerHTML = html;
  body.scrollTop = 0;
  if (targetIndex !== null) {
    requestAnimationFrame(() => {
      const el = body.querySelector(`[data-msg-index="${targetIndex}"]`);
      if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  }
}

function msgHTML(m, q, index, active) {
  const name = m.sender || '匿名';
  const reply = m.reply
    ? `<div class="reply-quote"><b>${esc(m.reply.sender || '')}</b>：${hl(richText(m.reply.text), q)}</div>`
    : '';
  return `
    <div class="msg-row${active ? ' active' : ''}" data-msg-index="${index}">
      <div class="avatar" style="background:${colorFor(name)}">${esc(initial(name))}</div>
      <div class="msg-main">
        <div class="msg-sender">${esc(name)}</div>
        ${reply}
        <div class="bubble">${hl(richText(m.text), q)}</div>
        <div class="msg-time">${esc(m.time || '')}</div>
      </div>
    </div>`;
}

function setDrawerHead(title, meta) {
  document.getElementById('drawerTitle').textContent = title;
  document.getElementById('drawerMeta').textContent = meta;
}

function richText(raw) {
  let s = esc(raw || '');
  s = s.replace(/\s*\(local_id=\d+\)/g, '');
  s = s.replace(/\[图片\]/g, '<span class="ph">图片</span>');
  s = s.replace(/\[表情\]/g, '<span class="ph">表情</span>');
  s = s.replace(/\[链接\/文件\]/g, '<span class="ph">链接/文件</span>');
  s = s.replace(/\[视频\]/g, '<span class="ph">视频</span>');
  s = s.replace(/\[语音\]/g, '<span class="ph">语音</span>');
  s = s.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener" class="ph">$1</a>');
  return s;
}

function linkSafe(t) { return richText(t); }

function renderMarkdown(md) {
  const lines = md.split('\n');
  let html = '';
  let inList = false;
  const closeList = () => { if (inList) { html += '</ul>'; inList = false; } };

  for (let raw of lines) {
    const line = raw.replace(/\s+$/, '');
    if (!line.trim()) { closeList(); continue; }

    const h = line.match(/^(#{2,4})\s+(.*)$/);
    if (h) { closeList(); const lvl = Math.min(h[1].length, 4); html += `<h${lvl}>${inline(h[2])}</h${lvl}>`; continue; }

    const check = line.match(/^\s*-\s*\[([ xX])\]\s*(.*)$/);
    if (check) {
      if (!inList) { html += '<ul>'; inList = true; }
      const done = check[1].toLowerCase() === 'x';
      html += `<li>${done ? '☑' : '☐'} ${inline(check[2])}</li>`;
      continue;
    }
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) {
      if (!inList) { html += '<ul>'; inList = true; }
      html += `<li>${inline(li[1])}</li>`;
      continue;
    }
    closeList();
    html += `<p>${inline(line)}</p>`;
  }
  closeList();
  return html;
}

function inline(t) {
  let s = esc(t);
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');
  s = linkify(s);
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener">$2</a>');
  return s;
}

function linkify(s) {
  return s.replace(/\[\[([^\]]+)\]\]/g, (_, name) => {
    const target = resolveLink(name.trim());
    if (target) return `<span class="wikilink" data-link="${esc(name.trim())}">${esc(displayName(name.trim()))}</span>`;
    return `<span class="wikilink dead">${esc(displayName(name.trim()))}</span>`;
  });
}

function resolveLink(name) {
  if (chatIndex[name]) return { type: 'chat', id: name };
  if (cardIndex[name]) return { type: 'card', id: name };
  if (noteIndex[name]) return { type: 'note', id: name };
  const intel = (DATA.intel || []).find((i) => i.id === name);
  if (intel) return { type: 'intel', id: name };
  return null;
}

function bindWikilink(el) {
  if (el.classList.contains('dead')) return;
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const name = el.dataset.link;
    const t = resolveLink(name);
    if (!t) return;
    if (t.type === 'chat') openChat(t.id);
    else if (t.type === 'card') openCard(t.id);
    else if (t.type === 'intel') openIntel(t.id);
    else if (t.type === 'note') openNote(t.id);
  });
}

function openNote(id) {
  const n = noteIndex[id];
  if (!n) return;
  setDrawerHead(n.title, `${esc(n.group)} · ${n.date}`);
  document.getElementById('chatSearch').classList.add('hidden');
  const body = document.getElementById('chatBody');
  body.innerHTML = `<div class="detail"><div class="md">${renderMarkdown(n.body)}</div></div>`;
  body.scrollTop = 0;
  body.querySelectorAll('.wikilink').forEach(bindWikilink);
  openDrawer();
}

function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function escapeAttr(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/"/g, '&quot;')
    .replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function normalizeSearchText(text) {
  return String(text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}
function makeSnippet(text, q, max = 150) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim();
  if (!raw) return '';
  const query = normalizeSearchText(q);
  if (!query) return raw.length > max ? raw.slice(0, max) + '…' : raw;
  const idx = normalizeSearchText(raw).indexOf(query);
  if (idx < 0) return raw.length > max ? raw.slice(0, max) + '…' : raw;
  const start = Math.max(0, idx - Math.floor(max / 3));
  const end = Math.min(raw.length, start + max);
  return (start > 0 ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : '');
}
function hl(html, q) {
  if (!q) return html;
  try {
    const re = new RegExp('(' + normalizeSearchText(q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    return html.replace(/>([^<]+)</g, (m, txt) => '>' + txt.replace(re, '<span class="hl">$1</span>') + '<');
  } catch {
    return html;
  }
}
function shorten(s, n) { s = String(s || ''); return s.length > n ? s.slice(0, n) + '…' : s; }
function displayName(s) { return s.replace(/^\d{4}-\d{2}-\d{2}-?/, '').replace(/-/g, ' ') || s; }
function statusLabel(s) {
  return ({ risk: '⚠ 风控', processed: '已处理', action: '⚡ 待行动', useful: '💡 可借鉴', to_verify: '🔍 待验证' })[s] || s;
}
function initial(name) {
  const c = String(name).replace(/^[^一-龥a-zA-Z0-9]+/, '').trim();
  return (c[0] || name[0] || '?');
}
function colorFor(name) {
  const colors = ['#5b8def','#07a35a','#e08e3c','#c9568f','#7b61ff','#2bb3b3','#d9685a','#4a7bb0'];
  let h = 0; for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return colors[h % colors.length];
}
function fmtTime(iso) { try { return new Date(iso).toLocaleString('zh-CN'); } catch { return iso; } }
function debounce(fn, ms) { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; }
function readDone(key) { return localStorage.getItem('act:' + key) === '1'; }
function writeDone(key, v) { if (v) localStorage.setItem('act:' + key, '1'); else localStorage.removeItem('act:' + key); }
