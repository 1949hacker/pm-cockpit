/* ============================================================
 * 渲染层：文档模型 → DOM
 * 视觉沿用原单文件版，结构由数据驱动。
 * ============================================================ */
import {
  STATUS, NODE_STATUS, CARD_FIELDS, KEEP_PREF,
  resolveKpis, calTypeFor, calLabel, fmtDate, daysTo, dayText, periodOf
} from './shared.js';
import { toast } from './dnd.js';
/* 板块工具条要直接改动文档模型 —— 依赖 editor.js 的变更函数
   （render.js ↔ editor.js 为循环引用，但双方只在函数体内使用对方的绑定，
     函数声明会提升，因此运行时安全） */
import {
  moveBlock, removeBlock, openBlockSettings, moveRow, removeRow,
  moveCardTo, removeCard, addRow, addCard, addColumn, addColumnToTable
} from './editor.js';

export const state = {
  doc: null,
  regions: [],
  regionId: '',
  editing: false,
  dirty: false,
  rev: 0,
  lastSaved: null,
  undo: [],
  redo: [],
  onChange: null
};

function el(tag, cls, text){
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function h(html){
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/* ---------- 状态映射 ---------- */
function statusLabel(kind, v){
  const list = kind === 'ex' ? STATUS.ex : (kind === 'st' ? STATUS.st : STATUS.lvl);
  const hit = list.find(x => x[0] === v);
  return hit ? hit[1] : (v || '');
}
function nodeLabel(v){
  const hit = NODE_STATUS.find(x => x[0] === v);
  return hit ? hit[1] : '待启动';
}
function toneOf(list, v){
  return (list.find(x => x[0] === v) || [v])[0];
}

/* ---------- 可编辑文本 ---------- */
function editable(target, value, opts){
  opts = opts || {};
  target.setAttribute('contenteditable', state.editing ? 'true' : 'false');
  target.textContent = value || '';
  if (opts.multiline) target.setAttribute('data-multiline', '1');
  return target;
}

/* ---------- 顶层渲染 ---------- */
export function renderAll(root){
  root.innerHTML = '';
  const doc = state.doc;
  if (!doc) return;

  /* 头部 */
  const head = el('div','head');
  const hl = el('div','head-l');
  const h1 = el('h1');
  editable(h1, doc.workspace.title, { field:'workspace.title' });
  hl.appendChild(h1);
  const meta = el('div','meta');
  meta.appendChild(editable(el('span', null, '负责人 '), ''));
  const owner = el('b');
  editable(owner, doc.workspace.owner || '（未填写）', { field:'workspace.owner' });
  meta.appendChild(owner);
  hl.appendChild(meta);
  head.appendChild(hl);

  if (doc.workspace.guide && doc.workspace.guide.length && doc.settings.showGuide !== false){
    const g = el('div','guide');
    g.appendChild(el('div','gt','三层阅读指引 · 按读者分层'));
    doc.workspace.guide.forEach(item => {
      const row = el('div');
      const lg = el('span','lg', item.level);
      const tx = el('span');
      editable(tx, item.text, { field:'guide:' + item.level });
      row.appendChild(lg); row.appendChild(tx);
      g.appendChild(row);
    });
    head.appendChild(g);
  }
  root.appendChild(head);

  /* 层级 */
  (doc.tiers || []).forEach(tier => {
    root.appendChild(renderTier(tier));
  });
}

function renderTier(tier){
  const layer = el('div','layer ' + tier.level.toLowerCase());
  const h = el('div','layer-h');
  h.appendChild(el('span','lv', tier.level));
  const who = el('span','who');
  editable(who, tier.title, { field:'tier.title:' + tier.id });
  h.appendChild(who);
  const note = el('span','note');
  editable(note, tier.desc || '', { field:'tier.desc:' + tier.id });
  h.appendChild(note);
  layer.appendChild(h);

  const body = el('div','layer-b');
  const blocks = tier.blocks || [];
  if (!blocks.length){
    const ph = el('div','edit-hint', '这一层还没有内容。点上方「＋ 添加板块」开始。');
    body.appendChild(ph);
  }
  blocks.forEach(b => body.appendChild(renderBlock(b, tier)));
  layer.appendChild(body);
  return layer;
}

/* ---------- 板块 ---------- */
export function renderBlock(block, tier){
  const wrap = el('div','blk');
  wrap.setAttribute('data-block-id', block.id);
  wrap.setAttribute('data-drag-kind', 'block');
  wrap.setAttribute('data-drag-id', block.id);
  if (tier) wrap.setAttribute('data-tier-id', tier.id);

  /* 板块工具条 */
  const tools = el('div','blk-tools');
  const grip = el('button','grip','⠿');
  grip.title = '按住拖动排序';
  grip.setAttribute('data-drag-handle','1');
  tools.appendChild(grip);
  tools.appendChild(iconBtn('↑','上移', () => moveBlock(block.id, -1)));
  tools.appendChild(iconBtn('↓','下移', () => moveBlock(block.id, 1)));
  if (block.type === 'table'){
    tools.appendChild(iconBtn('＋行','加一行', () => addRow(block.id)));
    tools.appendChild(iconBtn('＋列','加一列', () => addColumnToTable(block.id)));
  }
  if (block.type === 'kanban'){
    tools.appendChild(iconBtn('＋卡','加一张卡片', () => addCard(block.id)));
    tools.appendChild(iconBtn('＋列','加一列', () => addColumn(block.id)));
  }
  tools.appendChild(iconBtn('✎','编辑标题', () => openBlockSettings(block.id)));
  const del = iconBtn('✕','删除这个板块', () => removeBlock(block.id));
  del.classList.add('danger');
  tools.appendChild(del);
  wrap.appendChild(tools);

  const inner = renderBlockInner(block, tier);
  wrap.appendChild(inner);
  return wrap;
}

function renderBlockInner(block, tier){
  switch(block.type){
    case 'status':    return renderStatus(block);
    case 'kpi':       return renderKpi(block);
    case 'onething':  return renderOneThing(block);
    case 'table':     return renderTable(block);
    case 'kanban':    return renderKanban(block);
    case 'calendar':  return renderCalendar(block);
    case 'text':      return renderText(block);
    case 'milestones':return renderMilestones(block);
    default:          return el('div', null, '');
  }
}

function iconBtn(txt, title, onClick){
  const b = el('button', null, txt);
  b.title = title;
  b.addEventListener('click', e => { e.stopPropagation(); onClick(); });
  return b;
}

/* ---------- 状态灯 ---------- */
function renderStatus(block){
  const box = el('div','status');
  const badge = el('span','badge ' + (block.tone || 'y'));
  editable(badge, block.label || '', { field:'block.label:' + block.id });
  box.appendChild(badge);
  if (block.escalateIf){
    const thr = el('span','thr');
    thr.appendChild(document.createTextNode('转为红灯的条件：'));
    const b = el('b');
    editable(b, block.escalateIf, { field:'block.escalateIf:' + block.id });
    thr.appendChild(b);
    box.appendChild(thr);
  }
  return box;
}

/* ---------- KPI ---------- */
function renderKpi(block){
  const box = el('div','kpis');
  const kpis = resolveKpis(state.doc);
  const items = (block.items || []).map(it => {
    const k = kpis.find(x => x.id === it.id);
    return { ...it, value: k ? k.value : (it.value || 0) };
  });
  items.forEach(it => {
    const card = el('div','kpi ' + (it.tone || 'b'));
    if (it.source && it.source.kind === 'kanbanColumn'){
      card.style.cursor = 'pointer';
      card.title = '点击跳转到对应看板列';
      card.addEventListener('click', () => {
        const target = document.querySelector('.col[data-col-id="' + it.source.ref + '"]');
        if (target) target.scrollIntoView({ behavior:'smooth', block:'center' });
        else toast('未找到对应的看板列');
      });
    }
    card.appendChild(el('div','n', String(it.value)));
    const l = el('div','l');
    const lb = el('span','lbl');
    editable(lb, it.label || '', { field:'kpi.label:' + it.id });
    l.appendChild(lb);
    card.appendChild(l);
    box.appendChild(card);
  });
  return box;
}

/* ---------- 核心事项 ---------- */
function renderOneThing(block){
  const box = el('div','onething');
  const t = el('div','t');
  editable(t, block.title || '', { field:'block.title:' + block.id });
  box.appendChild(t);
  const d = el('div','d');
  editable(d, block.body || '', { field:'block.body:' + block.id, multiline:true });
  box.appendChild(d);
  if (block.why){
    const w = el('div','why');
    editable(w, block.why, { field:'block.why:' + block.id, multiline:true });
    box.appendChild(w);
  }
  return box;
}

/* ---------- 表格 ---------- */
function renderTable(block){
  const frag = document.createDocumentFragment();
  if (block.title){
    const sh = el('div','sub-h');
    sh.appendChild(el('div','bar'));
    const h3 = el('h3');
    editable(h3, block.title, { field:'block.title:' + block.id });
    sh.appendChild(h3);
    if (block.hint){
      const hint = el('span','hint');
      editable(hint, block.hint, { field:'block.hint:' + block.id });
      sh.appendChild(hint);
    }
    frag.appendChild(sh);
  }
  const table = el('table');
  const thead = el('thead');
  const hr = el('tr');
  hr.appendChild(el('th','drag-col'));
  (block.columns || []).forEach(c => {
    const th = el('th');
    editable(th, c.label || '', { field:'col.label:' + block.id + ':' + c.id });
    hr.appendChild(th);
  });
  thead.appendChild(hr);
  table.appendChild(thead);

  const tbody = el('tbody');
  (block.rows || []).forEach(row => {
    const tr = el('tr');
    tr.className = 'tbl-row';
    tr.setAttribute('data-item-id', row.id);
    tr.setAttribute('data-drag-kind', 'row');
    tr.setAttribute('data-drag-id', row.id);
    tr.setAttribute('data-block-id', block.id);

    const dc = el('td','drag-col');
    const ops = el('div','row-ops');
    const grip = el('span','row-grip','⠿');
    grip.setAttribute('data-drag-handle','1');
    grip.title = '按住拖动排序';
    ops.appendChild(grip);
    ops.appendChild(iconBtn('↑','上移', () => moveRow(block.id, row.id, -1)));
    ops.appendChild(iconBtn('↓','下移', () => moveRow(block.id, row.id, 1)));
    const dx = iconBtn('✕','删除该行', () => removeRow(block.id, row.id));
    dx.classList.add('danger');
    ops.appendChild(dx);
    dc.appendChild(ops);
    tr.appendChild(dc);

    (block.columns || []).forEach(c => {
      const td = el('td');
      const val = row.cells ? row.cells[c.id] : '';
      if (c.type === 'status' || c.type === 'level'){
        const kind = c.type === 'status' ? 'st' : 'lvl';
        const cur = row.status || row.level || 'r';
        const dot = el('span','lvdot ' + cur);
        const b = el('b', null, statusLabel(kind, cur));
        const wrap = el('span');
        wrap.appendChild(dot); wrap.appendChild(b);
        td.appendChild(wrap);
        td.setAttribute('data-field', c.id);
        td.setAttribute('data-status-kind', kind);
        td.setAttribute('data-status-value', cur);
      } else if (c.type === 'date'){
        const b = el('b', null, fmtDate(row.due || ''));
        td.appendChild(b);
        td.setAttribute('data-field', c.id);
        td.setAttribute('data-due', row.due || '');
      } else {
        editable(td, val || '', { field:'cell:' + block.id + ':' + row.id + ':' + c.id });
      }
      tr.appendChild(td);
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);
  frag.appendChild(table);
  return frag;
}

/* ---------- 看板 ---------- */
function renderKanban(block){
  const frag = document.createDocumentFragment();
  if (block.title){
    const sh = el('div','sub-h');
    sh.appendChild(el('div','bar'));
    const h3 = el('h3');
    editable(h3, block.title, { field:'block.title:' + block.id });
    sh.appendChild(h3);
    if (block.hint){
      const hint = el('span','hint');
      editable(hint, block.hint, { field:'block.hint:' + block.id });
      sh.appendChild(hint);
    }
    frag.appendChild(sh);
  }
  const kb = el('div','kb');
  (block.columns || []).forEach(col => {
    const c = el('div','col ' + col.id);
    c.setAttribute('data-col-id', col.id);
    const ch = el('div','col-h');
    const nm = el('div','nm');
    nm.appendChild(el('span','mk'));
    const nmt = el('span');
    editable(nmt, col.title || '', { field:'col.title:' + block.id + ':' + col.id });
    nm.appendChild(nmt);
    ch.appendChild(nm);
    const cnt = el('div','cnt', String((block.cards||[]).filter(x => x.columnId === col.id).length));
    ch.appendChild(cnt);
    c.appendChild(ch);

    (block.cards || []).filter(card => card.columnId === col.id).forEach(card => {
      c.appendChild(renderCard(block, card));
    });
    kb.appendChild(c);
  });
  frag.appendChild(kb);
  return frag;
}

function renderCard(block, card){
  const c = el('div','card open');
  c.setAttribute('data-item-id', card.id);
  c.setAttribute('data-drag-kind', 'card');
  c.setAttribute('data-drag-id', card.id);
  c.setAttribute('data-block-id', block.id);
  c.setAttribute('data-col-id', card.columnId || '');

  const tools = el('div','card-tools');
  const grip = el('button','grip','⠿');
  grip.title = '按住拖动（可跨列）';
  grip.setAttribute('data-drag-handle','1');
  tools.appendChild(grip);
  tools.appendChild(iconBtn('←','移到左列', () => moveCardTo(block.id, card.id, -1)));
  tools.appendChild(iconBtn('→','移到右列', () => moveCardTo(block.id, card.id, 1)));
  const dc = iconBtn('✕','删除这张卡', () => removeCard(block.id, card.id));
  dc.classList.add('danger');
  tools.appendChild(dc);
  c.appendChild(tools);

  const ct = el('div','ct');
  editable(ct, card.title || '', { field:'card.title:' + block.id + ':' + card.id });
  c.appendChild(ct);

  const keep = keepFieldOf(card);
  CARD_FIELDS.forEach(f => {
    if (f[0] === 'nod'){
      const row = el('div','row nod');
      row.appendChild(el('div','k', '节点'));
      const v = el('div','v');
      const nv = el('div','v nod-v');
      nv.setAttribute('data-st', (card.node && card.node.st) || 'n');
      nv.setAttribute('data-d', (card.node && card.node.d) || '');
      nv.innerHTML = '<span class="nd-badge ' + ((card.node && card.node.st) || 'n') + '"><span class="lvdot ' +
        ((card.node && card.node.st) || 'n') + '"></span>' + nodeLabel((card.node && card.node.st) || 'n') + '</span>' +
        (card.node && card.node.d ? '<span class="nod-sep">·</span><span class="nd">' + fmtDate(card.node.d) + '</span>' : '');
      v.appendChild(nv);
      row.appendChild(v);
      c.appendChild(row);
      return;
    }
    const row = el('div','row ' + f[0]);
    if (f[0] === keep) row.classList.add('keep');
    row.appendChild(el('div','k', f[1]));
    const v = el('div','v');
    editable(v, (card.fields && card.fields[f[0]]) || '', { field:'card.field:' + block.id + ':' + card.id + ':' + f[0], multiline:true });
    row.appendChild(v);
    c.appendChild(row);
  });
  return c;
}
function keepFieldOf(card){
  const vals = {};
  CARD_FIELDS.forEach(f => { vals[f[1]] = card.fields ? card.fields[f[0]] : ''; });
  for (const p of KEEP_PREF) if (vals[p]) return KEEP_PREF.find(k => k === p) && fieldKeyOf(p);
  return null;
}
function fieldKeyOf(label){
  const hit = CARD_FIELDS.find(f => f[1] === label);
  return hit ? hit[0] : null;
}

/* ---------- 日历 ---------- */
function renderCalendar(block){
  const frag = document.createDocumentFragment();
  const region = state.regions.find(r => r.id === (block.regionId || state.regionId)) || state.regions[0];
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();

  const head = el('div','sub-h');
  head.appendChild(el('div','bar'));
  const h3 = el('h3');
  editable(h3, block.title || '当月日历', { field:'block.title:' + block.id });
  head.appendChild(h3);
  const hint = el('span','hint', (region ? region.name : '') + ' · ' + y + ' 年 ' + (m+1) + ' 月');
  head.appendChild(hint);
  frag.appendChild(head);

  const grid = el('div','cal');
  ['日','一','二','三','四','五','六'].forEach(w => grid.appendChild(el('div','wd', w)));
  const first = new Date(y, m, 1).getDay();
  const dim = new Date(y, m+1, 0).getDate();
  for (let i = 0; i < first; i++) grid.appendChild(el('div','dy blank'));
  const todayKey = y + '-' + String(m+1).padStart(2,'0') + '-' + String(now.getDate()).padStart(2,'0');
  for (let d = 1; d <= dim; d++){
    const date = new Date(y, m, d);
    const key = y + '-' + String(m+1).padStart(2,'0') + '-' + String(d).padStart(2,'0');
    const t = region ? calTypeFor(date, region.settings) : 'w';
    const cell = el('div','dy t-' + t);
    cell.setAttribute('data-date', key);
    if (key === todayKey) cell.classList.add('today');
    cell.appendChild(el('span','d', String(d)));
    cell.appendChild(el('span','hn', calLabel(t)));
    grid.appendChild(cell);
  }
  frag.appendChild(grid);

  const legend = el('div','cal-legend');
  legend.innerHTML = '<b style="color:var(--g-ink)">绿=工作日</b>　<b style="color:var(--b-ink)">蓝=休息日</b>　<b style="color:var(--y-ink)">橙=节假日</b>　' +
    '<span>编辑态点日期循环切换</span>';
  frag.appendChild(legend);
  return frag;
}

/* ---------- 文本 ---------- */
function renderText(block){
  const d = el('div','rt');
  editable(d, block.text || '', { field:'block.text:' + block.id, multiline:true });
  return d;
}

/* ---------- 节点 ---------- */
function renderMilestones(block){
  const frag = document.createDocumentFragment();
  const head = el('div','sub-h');
  head.appendChild(el('div','bar'));
  const h3 = el('h3');
  editable(h3, block.title || '关键节点', { field:'block.title:' + block.id });
  head.appendChild(h3);
  const hint = el('span','hint', '每月一个节点 · 到期回顾');
  head.appendChild(hint);
  frag.appendChild(head);
  const list = el('div','ms-list');
  list.setAttribute('data-ms-list','1');
  list.setAttribute('data-period', block.period || periodOf());
  frag.appendChild(list);
  return frag;
}

/* ---------- 变更操作（供编辑器调用） ---------- */
export function pushUndo(){
  state.undo.push(JSON.stringify(state.doc));
  if (state.undo.length > 80) state.undo.shift();
  state.redo.length = 0;
}
export function markDirty(){
  state.dirty = true;
  if (state.onChange) state.onChange();
}
export function rerender(){
  const root = document.getElementById('content');
  const y = window.scrollY;
  renderAll(root);
  window.scrollTo(0, y);
  if (state.onChange) state.onChange();
}
