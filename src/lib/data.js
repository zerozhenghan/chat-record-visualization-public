import fs from 'fs';
import path from 'path';

function resolveDataRoot(input) {
  const fallback = path.join(process.cwd(), 'demo-data');
  if (!input) return fallback;
  return path.isAbsolute(input) ? input : path.resolve(process.cwd(), input);
}

const DATA_ROOT = resolveDataRoot(process.env.DATA_DIR);
const ACTIONS_DIR = '07_actions';
const ADD_SECTION = '## 从看板加入';

function listFiles(dir, ext) {
  const full = path.join(DATA_ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => !f.startsWith('.') && f.toLowerCase().endsWith(ext))
    .sort((a, b) => a.localeCompare(b, 'zh-Hans-CN'))
    .map((f) => ({ name: f, full: path.join(full, f) }));
}

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function stripQuotes(s) {
  return String(s).replace(/^["']|["']$/g, '');
}

function parseFrontmatter(text) {
  const m = String(text || '').match(/^---\s*\n([\s\S]*?)\n---\s*\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: String(text || '') };
  const lines = m[1].split('\n');
  const meta = {};
  let curKey = null;
  for (const raw of lines) {
    if (!raw.trim()) continue;
    const listItem = raw.match(/^\s*-\s+(.*)$/);
    if (listItem && curKey) {
      if (!Array.isArray(meta[curKey])) meta[curKey] = [];
      meta[curKey].push(stripQuotes(listItem[1].trim()));
      continue;
    }
    const kv = raw.match(/^([\w-]+):\s*(.*)$/);
    if (kv) {
      curKey = kv[1];
      const val = kv[2].trim();
      meta[curKey] = val === '' ? [] : stripQuotes(val);
    }
  }
  return { meta, body: m[2] };
}

function splitSections(body) {
  const sections = {};
  const order = [];
  const re = /^##\s+(.+)$/gm;
  let match;
  const marks = [];
  while ((match = re.exec(body))) {
    marks.push({ title: match[1].trim(), start: match.index, contentStart: re.lastIndex });
  }
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].start : body.length;
    const content = body.slice(marks[i].contentStart, end).trim();
    sections[marks[i].title] = content;
    order.push(marks[i].title);
  }
  return { sections, order };
}

function extractWikiLinks(text) {
  const out = [];
  const re = /\[\[([^\]]+)\]\]/g;
  let m;
  while ((m = re.exec(text))) out.push(m[1].trim());
  return out;
}

function extractActionItems(text) {
  const out = [];
  const lines = String(text || '').split('\n');
  for (const line of lines) {
    const check = line.match(/^\s*-\s*\[([ xX])\]\s*(.+)$/);
    if (check) {
      out.push({ checked: check[1].toLowerCase() === 'x', text: check[2].trim() });
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    if (bullet) {
      out.push({ checked: false, text: bullet[1].trim() });
    }
  }
  return out;
}

function extractCheckItems(text) {
  const out = [];
  const re = /^\s*-\s*\[([ xX])\]\s*(.+)$/gm;
  let m;
  while ((m = re.exec(text))) {
    out.push({ checked: m[1].toLowerCase() === 'x', text: m[2].trim() });
  }
  return out;
}

function firstHeadingTitle(body, fallback) {
  const m = String(body || '').match(/^#\s+(.+)$/m);
  return m ? m[1].trim() : fallback;
}

function pickSection(sections, names) {
  for (const n of names) if (sections[n] != null) return sections[n];
  for (const key of Object.keys(sections)) {
    if (names.some((n) => key.includes(n))) return sections[key];
  }
  return '';
}

function stripHeading(t) {
  return String(t || '').trim();
}

function toArray(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}

function guessDate(name) {
  const m = String(name).match(/(\d{4}-\d{2}-\d{2})/);
  return m ? m[1] : '';
}

function splitGroups(g) {
  if (!g) return [];
  return String(g)
    .split('/')
    .map((s) => s.trim())
    .filter(Boolean);
}

function normalizeSearchText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function joinParts(parts) {
  return parts
    .flatMap((p) => (Array.isArray(p) ? p : [p]))
    .map((p) => String(p || '').trim())
    .filter(Boolean);
}

function scoreMatches(entry, q) {
  const query = normalizeSearchText(q);
  if (!query) return 0;
  const hay = entry.searchText || '';
  const parts = query.split(/\s+/).filter(Boolean);
  if (!parts.length) return 0;
  if (!parts.every((part) => hay.includes(part))) return 0;

  let score = parts.length * 10;
  if ((entry.title || '').toLowerCase().includes(query)) score += 30;
  if ((entry.group || '').toLowerCase().includes(query)) score += 18;
  if ((entry.sender || '').toLowerCase().includes(query)) score += 18;
  if ((entry.date || '').toLowerCase().includes(query)) score += 15;
  if ((entry.time || '').toLowerCase().includes(query)) score += 12;
  if ((entry.tags || []).some((t) => String(t).toLowerCase().includes(query))) score += 12;
  if ((entry.kind || '') === 'chat-message') score += 8;
  return score;
}

function parseReply(raw) {
  const m = String(raw || '').match(/^回复\s*([^:：]{1,40}?)\s*[:：]\s*([\s\S]*)$/);
  if (!m) return { sender: '', text: stripXml(raw) };
  return { sender: m[1].trim(), text: stripXml(m[2]) };
}

function stripXml(s) {
  if (!s) return '';
  if (s.includes('<')) {
    const t = s.match(/<title>([\s\S]*?)<\/title>/);
    if (t && t[1].trim()) return t[1].trim();
    const stripped = s.replace(/<[^>]+>/g, '').trim();
    if (stripped) return stripped;
    return '[卡片消息]';
  }
  return s.trim();
}

function cleanSystem(s) {
  const c = String(s || '').match(/<content>([\s\S]*?)<\/content>/);
  if (c) return c[1].trim();
  if (String(s || '').includes('<')) return String(s || '').replace(/<[^>]+>/g, '').trim() || '系统消息';
  return String(s || '');
}

function parseMessage(line) {
  if (typeof line !== 'string') return null;
  const m = line.match(/^\[(\d{4}-\d{2}-\d{2})\s+(\d{2}:\d{2})\]\s*([\s\S]*)$/);
  if (!m) return { kind: 'text', time: '', sender: '', text: line, reply: null };
  const date = m[1];
  const time = m[2];
  let rest = m[3];

  if (rest.startsWith('[系统]')) {
    return { kind: 'system', time, date, sender: '', text: cleanSystem(rest.replace(/^\[系统\]\s*/, '')) };
  }
  const linkNotice = rest.match(/^\[(链接\/文件|链接|文件)\]\s*(.*)$/);
  if (linkNotice) {
    return { kind: 'notice', time, date, sender: '', text: linkNotice[2] || linkNotice[1] };
  }

  let reply = null;
  const replyIdx = rest.indexOf('↳');
  if (replyIdx !== -1) {
    const replyRaw = rest.slice(replyIdx).replace(/^↳\s*/, '').trim();
    rest = rest.slice(0, replyIdx).replace(/\n\s*$/, '').trimEnd();
    reply = parseReply(replyRaw);
  }

  const sm = rest.match(/^([^:：]{1,40}?)\s*[:：]\s*([\s\S]*)$/);
  let sender = '';
  let text = rest;
  if (sm) {
    sender = sm[1].trim();
    text = sm[2];
  }
  return { kind: 'msg', time, date, sender, text: text.trim(), reply };
}

function parseCleanedTimeline(body) {
  const re = /^###\s+(\d{1,2}:\d{2})\s*·\s*(.+)$/gm;
  const marks = [];
  let m;
  while ((m = re.exec(body))) {
    marks.push({ time: m[1], sender: m[2].trim(), contentStart: re.lastIndex, start: m.index });
  }
  const out = [];
  for (let i = 0; i < marks.length; i++) {
    const end = i + 1 < marks.length ? marks[i + 1].start : body.length;
    const raw = body.slice(marks[i].contentStart, end).trim();
    let reply = null;
    const textLines = [];
    for (const ln of raw.split('\n')) {
      const r = ln.match(/^\s*>\s*回复\s*([^：:]+)[：:]\s*([\s\S]*)$/);
      if (r) {
        reply = { sender: r[1].trim(), text: stripXml(r[2].trim()) };
        continue;
      }
      textLines.push(ln);
    }
    out.push({
      kind: 'msg',
      time: marks[i].time.padStart(5, '0'),
      sender: marks[i].sender,
      text: textLines.join('\n').trim(),
      reply,
    });
  }
  return out;
}

function buildCards() {
  return listFiles('03_topic_cards', '.md').map(({ name, full }) => {
    const text = readText(full);
    const { meta, body } = parseFrontmatter(text);
    const { sections, order } = splitSections(body);
    const id = name.replace(/\.md$/i, '');

    const oneLine = pickSection(sections, ['一句话结论']);
    const actionsText = pickSection(sections, ['可执行动作', '可直接执行的待办', '行动']);
    const related = extractWikiLinks(pickSection(sections, ['关联笔记', '关联']) || '');

    return {
      id,
      file: name,
      title: meta.topic || firstHeadingTitle(body, id),
      group: meta.source_group || meta.group || '',
      date: meta.date || guessDate(name),
      status: meta.status || '',
      importance: meta.importance || '',
      tags: toArray(meta.tags),
      oneLine: stripHeading(oneLine),
      actions: extractActionItems(actionsText || ''),
      related,
      sectionOrder: order,
      sections,
    };
  });
}

function buildIntel() {
  return listFiles('02_daily_intel', '.md').map(({ name, full }) => {
    const text = readText(full);
    const { meta, body } = parseFrontmatter(text);
    const { sections, order } = splitSections(body);
    const id = name.replace(/\.md$/i, '');
    const overview = pickSection(sections, ['先看这一页', '概览']);
    const mainLines = extractNumberedLines(overview);

    return {
      id,
      file: name,
      title: firstHeadingTitle(body, id),
      groups: splitGroups(meta.group),
      date: meta.date || guessDate(name),
      importance: meta.importance || '',
      tags: toArray(meta.tags),
      mainLines,
      links: extractWikiLinks(body),
      sectionOrder: order,
      sections,
    };
  });
}

function extractNumberedLines(text) {
  if (!text) return [];
  const out = [];
  const re = /^\s*\d+\.\s*(.+)$/gm;
  let m;
  while ((m = re.exec(text))) out.push(m[1].trim());
  return out;
}

function buildChats() {
  return listFiles('00_raw', '.json')
    .map(({ name, full }) => {
      let data;
      try {
        data = JSON.parse(readText(full));
      } catch {
        return null;
      }
      const id = name.replace(/\.json$/i, '');
      const messages = (data.messages || []).map(parseMessage).filter(Boolean);
      return {
        id,
        file: name,
        group: data.chat || id,
        date: (data.start_time || '').slice(0, 10) || guessDate(name),
        count: data.count || messages.length,
        messages,
      };
    })
    .filter(Boolean);
}

function buildCleaned() {
  const chats = [];
  const notes = [];
  for (const { name, full } of listFiles('01_cleaned', '.md')) {
    const text = readText(full);
    const { meta, body } = parseFrontmatter(text);
    const id = name.replace(/\.md$/i, '');
    const messages = parseCleanedTimeline(body);
    if (messages.length) {
      chats.push({
        id,
        file: name,
        group: meta.group || firstHeadingTitle(body, id),
        date: meta.date || meta.date_range || guessDate(name),
        count: messages.length,
        messages,
        source: 'cleaned',
      });
    } else {
      notes.push({
        id,
        file: name,
        title: firstHeadingTitle(body, id),
        group: meta.group || '',
        date: meta.date || meta.date_range || guessDate(name),
        body,
      });
    }
  }
  return { chats, notes };
}

function byDateDesc(a, b) {
  return String(b.date).localeCompare(String(a.date));
}

function getTodoFile() {
  const files = listFiles(ACTIONS_DIR, '.md');
  for (const f of files) {
    const { meta } = parseFrontmatter(readText(f.full));
    if (meta.type === 'actions') return f.full;
  }
  if (files[0]) return files[0].full;
  return path.join(DATA_ROOT, ACTIONS_DIR, '看板待办.md');
}

function todoCoreText(line) {
  return String(line).replace(/\s*（来源：.*?）\s*$/, '').trim();
}

function readTodoItems() {
  const fp = getTodoFile();
  if (!fs.existsSync(fp)) return [];
  return extractCheckItems(readText(fp)).map((i) => todoCoreText(i.text));
}

function defaultTodo() {
  return '---\ntype: actions\nstatus: active\ntags:\n  - 待办\n  - 看板\n---\n\n# 看板待办\n';
}

function addTodoItem(text, cardId) {
  const core = String(text || '').trim();
  if (!core) return { ok: false, error: '行动内容为空' };
  const fp = getTodoFile();
  fs.mkdirSync(path.dirname(fp), { recursive: true });
  let txt = fs.existsSync(fp) ? readText(fp) : defaultTodo();

  const existing = extractCheckItems(txt).map((i) => todoCoreText(i.text));
  if (existing.includes(core)) return { ok: true, duplicate: true, file: path.basename(fp) };

  const suffix = cardId ? ` （来源：[[${cardId}]]）` : '';
  const line = `- [ ] ${core}${suffix}`;

  if (!new RegExp('^##\\s+从看板加入\\s*$', 'm').test(txt)) {
    txt = txt.replace(/\s*$/, '') + '\n\n' + ADD_SECTION + '\n';
  }
  txt = txt.replace(/\s*$/, '') + '\n' + line + '\n';
  fs.writeFileSync(fp, txt, 'utf8');
  return { ok: true, duplicate: false, file: path.basename(fp) };
}

function buildSearchIndex({ cards, intel, chats, notes }) {
  const entries = [];

  for (const c of cards) {
    const parts = joinParts([
      c.title,
      c.group,
      c.date,
      c.status,
      c.importance,
      c.tags,
      c.oneLine,
      c.actions.map((a) => a.text),
      c.sectionOrder.map((title) => [title, c.sections[title]]),
    ]);
    entries.push({
      kind: 'card',
      id: c.id,
      title: c.title,
      group: c.group,
      date: c.date,
      tags: c.tags,
      snippetText: joinParts([c.oneLine, c.actions.map((a) => a.text), c.sectionOrder.map((title) => c.sections[title])]).join('\n'),
      searchText: normalizeSearchText(parts.join('\n')),
    });
  }

  for (const it of intel) {
    const parts = joinParts([
      it.title,
      it.groups,
      it.date,
      it.importance,
      it.tags,
      it.mainLines,
      it.sectionOrder.map((title) => [title, it.sections[title]]),
    ]);
    entries.push({
      kind: 'intel',
      id: it.id,
      title: it.title,
      group: it.groups.join(' / '),
      date: it.date,
      tags: it.tags,
      snippetText: joinParts([it.mainLines, it.sectionOrder.map((title) => it.sections[title])]).join('\n'),
      searchText: normalizeSearchText(parts.join('\n')),
    });
  }

  for (const n of notes) {
    const parts = joinParts([n.title, n.group, n.date, n.body]);
    entries.push({
      kind: 'note',
      id: n.id,
      title: n.title,
      group: n.group,
      date: n.date,
      tags: [],
      snippetText: n.body,
      searchText: normalizeSearchText(parts.join('\n')),
    });
  }

  for (const ch of chats) {
    ch.messages.forEach((m, messageIndex) => {
      const prev = ch.messages[messageIndex - 1];
      const next = ch.messages[messageIndex + 1];
      const parts = joinParts([
        ch.group,
        ch.date,
        m.date,
        m.time,
        m.sender,
        m.text,
        m.reply ? [m.reply.sender, m.reply.text] : [],
        prev ? [prev.sender, prev.time, prev.text] : [],
        next ? [next.sender, next.time, next.text] : [],
      ]);
      entries.push({
        kind: 'chat-message',
        id: `${ch.id}:${messageIndex}`,
        chatId: ch.id,
        messageIndex,
        title: ch.group,
        group: ch.group,
        date: ch.date,
        time: m.time || '',
        sender: m.sender || '匿名',
        tags: [],
        snippetText: joinParts([
          prev ? `${prev.sender || '匿名'}：${prev.text || ''}` : '',
          `${m.sender || '匿名'}：${m.text || ''}`,
          m.reply ? `回复 ${m.reply.sender || ''}：${m.reply.text || ''}` : '',
          next ? `${next.sender || '匿名'}：${next.text || ''}` : '',
        ]).join('\n'),
        searchText: normalizeSearchText(parts.join('\n')),
      });
    });
  }

  return entries;
}

function buildData() {
  const cards = buildCards();
  const intel = buildIntel();
  const cleaned = buildCleaned();
  const chats = buildChats().concat(cleaned.chats);
  const notes = cleaned.notes;
  const searchIndex = buildSearchIndex({ cards, intel, chats, notes });

  const groups = new Set();
  const dates = new Set();
  const tags = new Set();
  for (const c of cards) {
    splitGroups(c.group).forEach((g) => groups.add(g));
    if (c.date) dates.add(c.date);
    c.tags.forEach((t) => tags.add(t));
  }
  for (const it of intel) {
    it.groups.forEach((g) => groups.add(g));
    if (it.date) dates.add(it.date);
    it.tags.forEach((t) => tags.add(t));
  }
  for (const ch of chats) {
    if (ch.group) groups.add(ch.group);
    if (ch.date) dates.add(ch.date);
  }

  return {
    generatedAt: new Date().toISOString(),
    dataRoot: DATA_ROOT,
    groups: [...groups].sort(),
    dates: [...dates].sort().reverse(),
    tags: [...tags].sort(),
    cards: cards.sort(byDateDesc),
    intel: intel.sort(byDateDesc),
    chats,
    notes,
    searchIndex,
    addedActions: readTodoItems(),
    todoFile: path.basename(getTodoFile()),
  };
}

export {
  DATA_ROOT,
  ACTIONS_DIR,
  ADD_SECTION,
  addTodoItem,
  buildCards,
  buildChats,
  buildCleaned,
  buildData,
  buildIntel,
  buildSearchIndex,
  cleanSystem,
  defaultTodo,
  extractActionItems,
  extractCheckItems,
  extractNumberedLines,
  extractWikiLinks,
  firstHeadingTitle,
  getTodoFile,
  guessDate,
  joinParts,
  normalizeSearchText,
  parseCleanedTimeline,
  parseFrontmatter,
  parseMessage,
  readTodoItems,
  resolveDataRoot,
  scoreMatches,
  splitGroups,
  splitSections,
  stripHeading,
  todoCoreText,
  toArray,
};
