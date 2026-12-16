#!/usr/bin/env node
/* ============================================================
 * 旧版单文件 → 新版结构化文档 导入工具
 *   node scripts/import-legacy.mjs /路径/旧版看板.html > seed/seed.json
 * 零依赖：标签扫描（正确处理嵌套），按开标签属性精确匹配元素。
 * ============================================================ */
import fs from 'node:fs';

const src = process.argv[2];
if (!src){
  console.error('用法：node scripts/import-legacy.mjs <旧版单文件.html> > seed/seed.json');
  process.exit(1);
}
let html = fs.readFileSync(src, 'utf8');
/* 去掉脚本与注释，避免 JS 字符串里的标签干扰 */
html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');

/* ---------- 标签扫描 ---------- */
function openTagAt(h, i){
  const gt = h.indexOf('>', i);
  return gt < 0 ? '' : h.slice(i, gt + 1);
}
function elementRange(h, tag, start){
  const s = start;
  const gt = h.indexOf('>', s);
  if (gt < 0) return null;
  if (h[gt - 1] === '/') return [s, gt + 1];
  const re = new RegExp('<(/?)' + tag + '(?=[\\s>/])', 'g');
  re.lastIndex = gt + 1;
  let depth = 1, m;
  while ((m = re.exec(h))){
    if (m[1] === '/'){ depth--; if (depth === 0) return [s, m.index + m[0].length + 1]; }
    else depth++;
  }
  return null;
}
/** 全量查找：每个 <tag> 都独立计算其范围，因此嵌套元素也能被找到 */
function findAll(h, tag, pred){
  const out = [];
  const re = new RegExp('<' + tag + '(?=[\\s>])', 'g');
  let m;
  while ((m = re.exec(h))){
    const r = elementRange(h, tag, m.index);
    if (!r) { re.lastIndex = m.index + 1; continue; }
    const open = openTagAt(h, r[0]);
    if (!pred || pred(open, h.slice(r[0], r[1]))) out.push({ start:r[0], end:r[1], open, text:h.slice(r[0], r[1]) });
    re.lastIndex = m.index + 1;
  }
  return out;
}
function hasClass(open, name){
  const m = open.match(/class="([^"]*)"/);
  if (!m) return false;
  return m[1].split(/\s+/).indexOf(name) >= 0;
}
function decode(s){
  return String(s || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/div>/gi, '\n')
    .replace(/<\/p>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}
function attr(open, name){
  const m = open.match(new RegExp(name + '="([^"]*)"'));
  return m ? m[1] : '';
}
function innerOf(el){
  const gt = el.text.indexOf('>');
  const close = el.text.lastIndexOf('</');
  if (gt < 0 || close < 0) return '';
  return el.text.slice(gt + 1, close);
}

/* ---------- 头部 ---------- */
const h1El = findAll(html, 'h1')[0];
const title = h1El ? decode(innerOf(h1El)) : '项目交付工作看板';
const ownerSpan = findAll(html, 'span', (o, t) => /负责人/.test(t)).find(s => findAll(s.text, 'b').length);
const ownerB = ownerSpan ? findAll(ownerSpan.text, 'b')[0] : null;
const owner = ownerB ? decode(innerOf(ownerB)) : '';

/* 三层阅读指引 */
const guideRows = [];
const guideBox = findAll(html, 'div', o => hasClass(o, 'guide'))[0];
if (guideBox){
  /* 只取 guide 容器的直接子 div，避免把整块容器当成一行 */
  const rowsIn = [];
  let pos = 0;
  while (pos < guideBox.text.length){
    const idx = guideBox.text.indexOf('<div', pos);
    if (idx < 0) break;
    const r = elementRange(guideBox.text, 'div', idx);
    if (!r) break;
    if (r[0] !== 0) rowsIn.push({ text: guideBox.text.slice(r[0], r[1]) });
    pos = r[1];
  }
  for (const row of rowsIn){
    const lg = findAll(row.text, 'span', o => hasClass(o, 'lg'))[0];
    if (!lg) continue;
    const lvl = decode(innerOf(lg));
    const rest = decode(row.text.replace(lg.text, ''));
    if (lvl) guideRows.push({ level:lvl, text:rest });
  }
}

/* ---------- L0 状态灯 ---------- */
const statusBox = findAll(html, 'div', o => hasClass(o, 'status'))[0];
let statusBlock = null;
if (statusBox){
  const badge = findAll(statusBox.text, 'span', o => hasClass(o, 'badge'))[0];
  const thrM = statusBox.text.match(/条件：\s*<b>([\s\S]*?)<\/b>/);
  if (badge){
    const tone = (attr(badge.open, 'class').match(/badge (\w+)/) || [])[1] || 'y';
    statusBlock = {
      type:'status',
      tone,
      label: decode(innerOf(badge)),
      escalateTo:'红灯',
      escalateIf: thrM ? decode(thrM[1]) : ''
    };
  }
}

/* ---------- L0 最核心事项 ---------- */
const oneBox = findAll(html, 'div', o => hasClass(o, 'onething'))[0];
let oneBlock = null;
if (oneBox){
  const t = findAll(oneBox.text, 'div', o => hasClass(o, 't'))[0];
  const d = findAll(oneBox.text, 'div', o => hasClass(o, 'd'))[0];
  const w = findAll(oneBox.text, 'div', o => hasClass(o, 'why'))[0];
  oneBlock = {
    type:'onething',
    title: t ? decode(innerOf(t)) : '最核心事项',
    body: d ? decode(innerOf(d)) : '',
    why: w ? decode(innerOf(w)) : ''
  };
}

/* ---------- L0 KPI ---------- */
const kpiBlock = { type:'kpi', items:[] };
for (const k of findAll(html, 'div', o => hasClass(o, 'kpi'))){
  const tone = (attr(k.open, 'class').match(/kpi (\w+)/) || [])[1] || 'b';
  const sync = attr(k.open, 'data-sync');
  const lEl = findAll(k.text, 'div', o => hasClass(o, 'l'))[0];
  if (!lEl) continue;
  kpiBlock.items.push({
    id:'kpi_' + (sync || tone),
    label: decode(innerOf(lEl)),
    tone,
    source: sync ? { kind:'kanbanColumn', ref:sync } : undefined
  });
}

/* ---------- 表格 ---------- */
function guessColType(label){
  if (/状态|判定/.test(label)) return 'status';
  if (/等级|级别/.test(label)) return 'level';
  if (/截止|到期|日期/.test(label)) return 'date';
  return 'text';
}
function parseTable(tableEl, defTitle, defHint){
  const cols = [];
  const thead = findAll(tableEl.text, 'thead')[0];
  if (thead){
    for (const th of findAll(thead.text, 'th')){
      const label = decode(innerOf(th));
      if (!label) continue;
      cols.push({ id:'c' + (cols.length + 1), label, type:guessColType(label) });
    }
  }
  const rows = [];
  const tbody = findAll(tableEl.text, 'tbody')[0];
  if (tbody){
    for (const tr of findAll(tbody.text, 'tr')){
      const cells = [];
      let status = '', level = '', due = '';
      for (const td of findAll(tr.text, 'td')){
        const cls = attr(td.open, 'class');
        if (/drag-col/.test(cls)) continue;
        if (/\bopt\b/.test(cls)){
          const v = attr(td.open, 'data-v');
          if (/\b(st|ex)\b/.test(cls)) status = v; else level = v;
          cells.push('');
          continue;
        }
        if (/due-cell/.test(cls)){
          due = attr(td.open, 'data-d');
          cells.push(decode(innerOf(td)));
          continue;
        }
        cells.push(decode(innerOf(td)));
      }
      if (!cells.length) continue;
      const row = { id:'row_' + (rows.length + 1), regions:[], cells:{}, status, level, due };
      cols.forEach((c, i) => { row.cells[c.id] = cells[i] || ''; });
      rows.push(row);
    }
  }
  return { type:'table', title:defTitle, hint:defHint, columns:cols, rows };
}
/* 表格的标题/说明：取其前方最近的 h3 与 span.hint */
function headingBefore(tableEl){
  const before = html.slice(0, tableEl.start);
  const h3s = findAll(before, 'h3');
  const title = h3s.length ? decode(innerOf(h3s[h3s.length - 1])) : '';
  const hints = findAll(before, 'span', o => hasClass(o, 'hint'));
  const hint = hints.length ? decode(innerOf(hints[hints.length - 1])) : '';
  return { title, hint };
}

/* ---------- 看板 ---------- */
const kbBox = findAll(html, 'div', o => hasClass(o, 'kb'))[0];
let kanbanBlock = { type:'kanban', title:'进展看板', hint:'每张卡片标注执行人与完成标准', columns:[], cards:[] };
if (kbBox){
  const FKEY = { '执行人':'own','来源':'src','说明':'dsc','需求':'need','卡点':'blk','影响':'imp','依据':'evi','完成标准':'std' };
  for (const col of findAll(kbBox.text, 'div', o => /\bcol c\d\b/.test(attr(o, 'class')))){
    const colId = (attr(col.open, 'class').match(/\b(c\d)\b/) || [])[1];
    if (!colId) continue;
    const nm = findAll(col.text, 'div', o => hasClass(o, 'nm'))[0];
    kanbanBlock.columns.push({
      id: colId,
      title: nm ? decode(innerOf(nm)) : colId,
      tone: ({c1:'g',c2:'b',c3:'a',c4:'r'})[colId] || 'b'
    });
    for (const card of findAll(col.text, 'div', o => hasClass(o, 'card'))){
      const ct = findAll(card.text, 'div', o => hasClass(o, 'ct'))[0];
      const fields = {};
      for (const row of findAll(card.text, 'div', o => hasClass(o, 'row'))){
        const kEl = findAll(row.text, 'div', o => hasClass(o, 'k'))[0];
        const vEl = findAll(row.text, 'div', o => hasClass(o, 'v'))[0];
        if (!kEl || !vEl) continue;
        const label = decode(innerOf(kEl));
        if (label === '节点') continue;
        const key = FKEY[label];
        if (!key) continue;
        fields[key] = decode(innerOf(vEl));
      }
      let node = { st:'n', d:'' };
      const nodM = card.text.match(/data-st="(\w+)"\s+data-d="([^"]*)"/);
      if (nodM) node = { st:nodM[1], d:nodM[2] };
      kanbanBlock.cards.push({
        id:'card_' + (kanbanBlock.cards.length + 1),
        regions:[],
        title: ct ? decode(innerOf(ct)) : '未命名',
        columnId: colId,
        fields,
        node
      });
    }
  }
}

/* ---------- 组装 ---------- */
let uidN = 0;
const nid = p => p + '_' + (++uidN);
const tiers = [
  { id:'tier_l0', level:'L0', title:'30 秒速览', desc:'结论与本页核心事项', blocks:[] },
  { id:'tier_l1', level:'L1', title:'需上级领导决策或跨部门协同事项', desc:'上半部 · 直属领导 / 下半部 · 部门协同', blocks:[] },
  { id:'tier_l2', level:'L2', title:'执行清单', desc:'清单详情 · 含完成标准与风险台账', blocks:[] }
];
if (statusBlock) tiers[0].blocks.push({ id:nid('blk'), ...statusBlock });
if (kpiBlock.items.length) tiers[0].blocks.push({ id:nid('blk'), ...kpiBlock });
if (oneBlock) tiers[0].blocks.push({ id:nid('blk'), ...oneBlock });
tiers[0].blocks.push({ id:nid('blk'), type:'calendar', regionId:'', title:'当月日历' });

/* 四张表：按出现顺序，取其前方最近的小标题 */
const tables = findAll(html, 'table');
tables.forEach(t => {
  const { title:tTitle, hint } = headingBefore(t);
  const parsed = parseTable(t, tTitle, hint);
  if (tTitle.includes('需领导拍板')) tiers[1].blocks.push({ id:nid('blk'), ...parsed });
  else if (tTitle.includes('协同方对照')) tiers[1].blocks.push({ id:nid('blk'), ...parsed });
  else if (tTitle.includes('我的动作清单')) tiers[2].blocks.push({ id:nid('blk'), ...parsed });
  else if (tTitle.includes('风险台账')) tiers[2].blocks.push({ id:nid('blk'), ...parsed });
});
if (kanbanBlock.cards.length) tiers[1].blocks.push({ id:nid('blk'), ...kanbanBlock });
tiers[2].blocks.push({ id:nid('blk'), type:'milestones', title:'关键节点', period:'' });

const doc = {
  version: 1,
  workspace: {
    title, owner,
    guide: guideRows.length ? guideRows : [
      { level:'L0', text:'30秒速览' },
      { level:'L1', text:'直属领导与协同方 —— 决策项 + 各协同方对照' },
      { level:'L2', text:'执行清单 —— 本人动作、完成标准与风险台账' }
    ]
  },
  tiers,
  settings: { showGuide:true }
};
process.stdout.write(JSON.stringify(doc, null, 2));
