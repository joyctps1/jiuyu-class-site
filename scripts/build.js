// 讀取 content/*.md 和 src/template.html，產生 index.html（只用 Node.js 內建功能）
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const DAYS = ['星期一', '星期二', '星期三', '星期四', '星期五'];
const BOOK = ['回家作業', '攜帶物品', '提醒事項'];

class ContentError extends Error {}
const fail = (file, msg) => { throw new ContentError(`content/${file}：${msg}`); };

function read(file) {
  const text = fs.readFileSync(path.join(root, 'content', file), 'utf8')
    .replace(/^﻿/, '').replace(/\r\n?/g, '\n').replace(/<!--[\s\S]*?-->/g, '');
  if (text.includes('<!--') || text.includes('-->')) fail(file, '註解符號 <!-- 和 --> 沒有成對');
  if (/(09\d{2}|\+886[- ]?9\d{2})[- ]?\d{3}[- ]?\d{3}/.test(text)) fail(file, '偵測到手機號碼。網站是公開的，請刪除私人電話');
  return text;
}

const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const inline = s => esc(s)
  .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
  .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>');

// 內文：空行分段，「- 」為條列
function blocks(text) {
  let html = '', para = [], list = [];
  const flush = () => {
    if (para.length) html += `<p>${para.map(inline).join('<br>')}</p>`;
    if (list.length) html += `<ul>${list.map(x => `<li>${inline(x)}</li>`).join('')}</ul>`;
    para = []; list = [];
  };
  for (const line of text.split('\n').map(l => l.trim())) {
    if (!line) flush();
    else if (line.startsWith('- ')) { if (para.length) flush(); list.push(line.slice(2)); }
    else { if (list.length) flush(); para.push(line); }
  }
  flush();
  return html;
}

// 依指定層級的標題切段
function split(text, level) {
  const parts = text.split(new RegExp(`^${'#'.repeat(level)}(?!#)[ \\t]*(.*)$`, 'm'));
  const sections = [];
  for (let i = 1; i < parts.length; i += 2) sections.push({ head: parts[i].trim(), body: parts[i + 1].trim() });
  return { before: parts[0].trim(), sections };
}

function date(file, s) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  const d = m && new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  if (!d || d.toISOString().slice(0, 10) !== s) fail(file, `日期「${s}」不正確，請寫成 2026-12-01 這種格式`);
  return `<time datetime="${s}">${+m[2]}月${+m[3]}日（${'日一二三四五六'[d.getUTCDay()]}）</time>`;
}

function home() {
  const file = 'index.md';
  let text = read(file);
  const front = /^\s*---\n([\s\S]*?)\n---\n/.exec(text);
  if (!front) fail(file, '檔案開頭要有兩行 --- 包住的網站名稱與年級班別');
  const meta = {};
  for (const line of front[1].split('\n')) {
    const m = /^([^:：]+)[:：](.*)$/.exec(line);
    if (m) meta[m[1].trim()] = m[2].trim();
  }
  if (!meta['網站名稱']) fail(file, '缺少「網站名稱」');
  const { before, sections } = split(text.slice(front[0].length), 2);
  const names = ['班呼', '久于老師的話', '最新公告'];
  if (before || sections.map(s => s.head).sort().join() !== [...names].sort().join())
    fail(file, `「## 」標題必須剛好是：${names.join('、')}`);
  const get = n => sections.find(s => s.head === n).body;
  if (!get('班呼')) fail(file, '班呼是空的');

  const cheer = get('班呼').split('\n').filter(l => l.trim())
    .map(l => inline(l.trim()).replace(/，(?=.)/g, '，<wbr>')).join('<br>');
  const msg = get('久于老師的話') || '待補：老師想對家長和學生說的話';
  const message = msg.startsWith('待補') ? `<div class="todo">${blocks(msg)}</div>` : blocks(msg);

  const parsed = split(get('最新公告'), 3);
  if (parsed.before) fail(file, '每則公告要用「### 日期 標題」開頭');
  const items = parsed.sections.map(s => {
    const m = /^(\S+)\s+(.+)$/.exec(s.head);
    if (!m) fail(file, `公告標題「${s.head}」要寫成「### 2026-12-01 標題」`);
    if (!s.body) fail(file, `公告「${m[2]}」沒有內容`);
    return { key: m[1], html: `<div class="item">${date(file, m[1])}<h3>${inline(m[2])}</h3>${blocks(s.body)}</div>` };
  }).sort((a, b) => b.key.localeCompare(a.key));
  let news = items.slice(0, 3).map(i => i.html).join('') || '<p class="todo">待補：公告日期、標題與內容</p>';
  if (items.length > 3) news += `<details><summary>更早的公告</summary>${items.slice(3).map(i => i.html).join('')}</details>`;

  return {
    title: esc(meta['網站名稱']),
    classLine: meta['年級班別'] ? `<p>年級班別：${esc(meta['年級班別'])}</p>` : '',
    cheer, message, news,
  };
}

function timetable() {
  const file = 'timetable.md';
  const lines = read(file).split('\n').map(l => l.trim()).filter(Boolean);
  const heading = lines.shift() || '';
  if (!heading.startsWith('# ')) fail(file, '第一行要是「# 課表標題」');
  const rows = lines.map(l => {
    if (!l.startsWith('|') || !l.endsWith('|')) fail(file, `這一行不是完整的表格列：${l}`);
    return l.slice(1, -1).split('|').map(c => c.trim());
  });
  const header = ['節次', '時間', ...DAYS];
  if (!rows[0] || rows[0].join() !== header.join()) fail(file, `表頭必須是：${header.join('、')}`);
  const data = rows.slice(2);
  if (!data.length) fail(file, '表格裡沒有任何節次');
  data.forEach((r, i) => {
    if (r.length !== header.length) fail(file, `第 ${i + 1} 列應有 ${header.length} 格，目前是 ${r.length} 格`);
    if (r[0] !== String(i + 1)) fail(file, `節次要從 1 依序編號，第 ${i + 1} 列寫的是「${r[0]}」`);
  });
  const cell = c => {
    if (!c) return 0;
    const [a, ...b] = c.split('/');
    return [esc(a.trim()), esc(b.join('/').trim())];
  };
  return {
    timetableTitle: esc(heading.slice(2).trim()),
    timetableData: JSON.stringify({
      times: data.map(r => esc(r[1])),
      week: DAYS.map((_, d) => data.map(r => cell(r[d + 2]))),
    }).replace(/</g, '\\u003c'),
  };
}

function contactBook() {
  const file = 'contact-book.md';
  const { before, sections } = split(read(file).replace(/^\s*# .*$/m, ''), 2);
  if (before) fail(file, '每一天要用「## 日期」開頭');
  const seen = new Set();
  const days = sections.map(s => {
    const label = date(file, s.head);
    if (seen.has(s.head)) fail(file, `日期 ${s.head} 重複了`);
    seen.add(s.head);
    const sub = split(s.body, 3);
    if (sub.before || sub.sections.map(x => x.head).sort().join() !== [...BOOK].sort().join())
      fail(file, `${s.head} 的小標題必須剛好是：${BOOK.join('、')}`);
    const rows = BOOK.map(n => {
      const body = sub.sections.find(x => x.head === n).body;
      if (!body) fail(file, `${s.head} 的「${n}」是空的，沒有事項請寫「- 無」`);
      return `<div><dt>${n}</dt><dd class="filled">${blocks(body)}</dd></div>`;
    }).join('');
    return { key: s.head, label, html: `<dl><div><dt>日期</dt><dd class="filled">${label}</dd></div>${rows}</dl>` };
  }).sort((a, b) => b.key.localeCompare(a.key));
  if (!days.length) {
    return { contactBook: `<dl>${['日期', ...BOOK].map(n => `<div><dt>${n}</dt><dd>待補</dd></div>`).join('')}</dl>` };
  }
  let html = days[0].html;
  if (days.length > 1) html += `<details><summary>之前的聯絡簿</summary>${days.slice(1).map(d => d.html).join('')}</details>`;
  return { contactBook: html };
}

function build() {
  const values = { ...home(), ...timetable(), ...contactBook() };
  const template = fs.readFileSync(path.join(root, 'src', 'template.html'), 'utf8');
  const html = template.replace(/\{\{(\w+)\}\}/g, (_, k) => {
    if (!(k in values)) throw new Error(`範本裡有不認得的欄位：${k}`);
    return values[k];
  });
  fs.writeFileSync(path.join(root, 'index.html'), html);
  return html;
}

module.exports = build;
if (require.main === module) {
  try { build(); console.log('已產生 index.html'); }
  catch (e) { console.error(`產生失敗，index.html 沒有更動。\n${e.message}`); process.exit(1); }
}
