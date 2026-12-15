/* ============================================================
 * 编辑器：就地编辑、板块增删改排、状态/日期控件、撤销重做
 * ============================================================ */
import {
  STATUS, NODE_STATUS, CARD_FIELDS, emptyBlock, emptyItem, uid,
  calTypeFor, calLabel, nextDayType, periodOf
} from './shared.js';
import { state, renderAll, rerender, markDirty, pushUndo, esc } from './render.js';
import { toast } from './dnd.js';
/* 统一出口：让 app.js 只需从 editor.js 取用交互能力 */
export { toast };

/* API 客户端（编辑器内部少量调用） */
async function api(path, opts){
  const o = Object.assign({ headers:{} }, opts || {});
  if (o.body && typeof o.body !== 'string'){
    o.body = JSON.stringify(o.body);
    o.headers['content-type'] = 'application/json';
  }
  const res = await fetch(path, o);
  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('json') ? await res.json() : await res.text();
  if (!res.ok) throw new Error((data && data.error) || ('请求失败 ' + res.status));
  return data;
}

/* ---------- 通用：按 field 路径写值 ---------- */
function setByField(doc, field, value){
  if (field.indexOf('workspace.title') === 0){ doc.workspace.title = value; return; }
  if (field.indexOf('workspace.owner') === 0){ doc.workspace.owner = value; return; }
  if (field.indexOf('guide:') === 0){
    const lv = field.slice(6);
    const g = (doc.workspace.guide || []).find(x => x.level === lv);
    if (g) g.text = value;
    return;
  }
  if (field.indexOf('tier.title:') === 0){
    const id = field.slice(11);
    const t = (doc.tiers || []).find(x => x.id === id);
    if (t) t.title = value;
    return;
  }
  if (field.indexOf('tier.desc:') === 0){
    const id = field.slice(10);
    const t = (doc.tiers || []).find(x => x.id === id);
    if (t) t.desc = value;
    return;
  }
  const parts = field.split(':');
  /* block.<prop>:<blockId> */
  if (parts[0] === 'block' && parts.length >= 3){
    const b = findBlock(doc, parts[2]);
    if (b) b[parts[1]] = value;
    return;
  }
  /* col.label:<blockId>:<colId> */
  if (parts[0] === 'col.label' && parts.length >= 4){
    const b = findBlock(doc, parts[2]);
    if (b){
      const c = (b.columns || []).find(x => x.id === parts[3]);
      if (c) c.label = value;
    }
    return;
  }
  /* col.title:<blockId>:<colId> */
  if (parts[0] === 'col.title' && parts.length >= 4){
    const b = findBlock(doc, parts[2]);
    if (b){
      const c = (b.columns || []).find(x => x.id === parts[3]);
      if (c) c.title = value;
    }
    return;
  }
  /* card.title:<blockId>:<cardId> */
  if (parts[0] === 'card.title' && parts.length >= 4){
    const b = findBlock(doc, parts[2]);
    if (b){
      const c = (b.cards || []).find(x => x.id === parts[3]);
      if (c) c.title = value;
    }
    return;
  }
  /* card.field:<blockId>:<cardId>:<fieldKey> */
  if (parts[0] === 'card.field' && parts.length >= 5){
    const b = findBlock(doc, parts[2]);
    if (b){
      const c = (b.cards || []).find(x => x.id === parts[3]);
      if (c){ c.fields = c.fields || {}; c.fields[parts[4]] = value; }
    }
    return;
  }
  /* cell:<blockId>:<rowId>:<colId> */
  if (parts[0] === 'cell' && parts.length >= 5){
    const b = findBlock(doc, parts[2]);
    if (b){
      const r = (b.rows || []).find(x => x.id === parts[3]);
      if (r){ r.cells = r.cells || {}; r.cells[parts[4]] = value; }
    }
    return;
  }
}
function findBlock(doc, id){
  let hit = null;
  (doc.tiers || []).forEach(t => (t.blocks || []).forEach(b => { if (b.id === id) hit = b; }));
  return hit;
}

/* ---------- 状态/日期控件（编辑态） ---------- */
function mountControls(root){
  if (!state.editing) return;
  /* 表格里的状态下拉 */
  root.querySelectorAll('td[data-status-kind]').forEach(td => {
    if (td.querySelector('select')) return;
    const kind = td.getAttribute('data-status-kind');
    const cur = td.getAttribute('data-status-value') || 'r';
    const list = kind === 'ex' ? STATUS.ex : (kind === 'st' ? STATUS.st : STATUS.lvl);
    const sel = document.createElement('select');
    sel.className = 'ctl';
    list.forEach(([v, label]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = label;
      if (v === cur) o.selected = true;
      sel.appendChild(o);
    });
    sel.addEventListener('change', () => {
      pushUndo();
      const tr = td.closest('tr');
      const bid = tr ? tr.getAttribute('data-block-id') : '';
      const b = findBlock(state.doc, bid);
      if (b){
        const row = (b.rows || []).find(r => r.id === tr.getAttribute('data-item-id'));
        if (row){ row.status = sel.value; }
      }
      markDirty();
      rerender();
    });
    td.innerHTML = '';
    td.appendChild(sel);
  });
  /* 表格里的日期 */
  root.querySelectorAll('td[data-due]').forEach(td => {
    if (td.querySelector('input')) return;
    const inp = document.createElement('input');
    inp.type = 'date';
    inp.className = 'ctl date';
    inp.value = td.getAttribute('data-due') || '';
    inp.addEventListener('change', () => {
      pushUndo();
      const tr = td.closest('tr');
      const b = findBlock(state.doc, tr.getAttribute('data-block-id'));
      if (b){
        const row = (b.rows || []).find(r => r.id === tr.getAttribute('data-item-id'));
        if (row) row.due = inp.value;
      }
      markDirty();
      rerender();
    });
    td.innerHTML = '';
    td.appendChild(inp);
  });
  /* 卡片的节点：状态下拉 + 日期 */
  root.querySelectorAll('.nod-v').forEach(nv => {
    if (nv.querySelector('select')) return;
    const card = nv.closest('[data-item-id]');
    const bid = card ? card.getAttribute('data-block-id') : '';
    const cid = card ? card.getAttribute('data-item-id') : '';
    const st = nv.getAttribute('data-st') || 'n';
    const dd = nv.getAttribute('data-d') || '';
    const sel = document.createElement('select');
    sel.className = 'ctl';
    NODE_STATUS.forEach(([v, label]) => {
      const o = document.createElement('option');
      o.value = v; o.textContent = label;
      if (v === st) o.selected = true;
      sel.appendChild(o);
    });
    const sep = document.createElement('span');
    sep.className = 'nod-sep'; sep.textContent = '·';
    const inp = document.createElement('input');
    inp.type = 'date'; inp.className = 'ctl date'; inp.value = dd;
    sel.addEventListener('change', () => {
      pushUndo();
      const b = findBlock(state.doc, bid);
      const c = b && (b.cards || []).find(x => x.id === cid);
      if (c){ c.node = c.node || {}; c.node.st = sel.value; }
      markDirty(); rerender();
    });
    inp.addEventListener('change', () => {
      pushUndo();
      const b = findBlock(state.doc, bid);
      const c = b && (b.cards || []).find(x => x.id === cid);
      if (c){ c.node = c.node || {}; c.node.d = inp.value; }
      markDirty(); rerender();
    });
    nv.innerHTML = '';
    nv.appendChild(sel); nv.appendChild(sep); nv.appendChild(inp);
  });
}

/* ---------- 日历点击切换 ---------- */
function bindCalendar(root){
  root.querySelectorAll('.cal .dy[data-date]').forEach(cell => {
    cell.addEventListener('click', () => {
      if (!state.editing) return;
      const region = state.regions.find(r => r.id === state.regionId);
      if (!region) return;
      const key = cell.getAttribute('data-date');
      const s = region.settings || {};
      const p = key.split('-');
      const date = new Date(+p[0], +p[1] - 1, +p[2]);
      const cur = calTypeFor(date, s);
      const next = nextDayType(cur);
      s.overrides = s.overrides || {};
      s.overrides[key] = next;
      region.settings = s;
      pushUndo();
      markDirty();
      rerender();
      toast(key + ' → ' + calLabel(next));
    });
  });
}

/* ---------- 卡片展开/收起 ---------- */
function bindCollapse(root){
  root.querySelectorAll('.card').forEach(card => {
    card.addEventListener('click', e => {
      if (state.editing) return;
      if (e.target.closest('.card-tools')) return;
      if (!e.target.closest('.ct')) return;
      const sel = window.getSelection ? window.getSelection() : null;
      if (sel && String(sel).length) return;
      card.classList.toggle('open');
    });
  });
}

/* ---------- 板块操作 ---------- */
export function moveBlock(blockId, dir){
  const doc = state.doc;
  for (const tier of doc.tiers || []){
    const idx = (tier.blocks || []).findIndex(b => b.id === blockId);
    if (idx < 0) continue;
    const to = idx + dir;
    if (to < 0 || to >= tier.blocks.length){ toast(dir < 0 ? '已在最上方' : '已在最下方'); return; }
    pushUndo();
    const [b] = tier.blocks.splice(idx, 1);
    tier.blocks.splice(to, 0, b);
    markDirty(); rerender();
    return;
  }
}
export function removeBlock(blockId){
  if (!confirm('删除这个板块？此操作可撤销。')) return;
  pushUndo();
  for (const tier of state.doc.tiers || []){
    const idx = (tier.blocks || []).findIndex(b => b.id === blockId);
    if (idx >= 0){ tier.blocks.splice(idx, 1); break; }
  }
  markDirty(); rerender();
  toast('已删除板块，撤销可恢复');
}
export function openBlockSettings(blockId){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  const kindLabel = {
    status:'状态灯', kpi:'数字卡组', onething:'核心事项', table:'表格',
    kanban:'看板', calendar:'日历', text:'文本', milestones:'关键节点'
  }[b.type] || b.type;
  openModal('板块设置 · ' + kindLabel, body => {
    body.innerHTML =
      '<div class="fld"><label class="fld-l">板块类型</label><input value="' + esc(kindLabel) + '" readonly></div>' +
      '<div class="fld"><label class="fld-l">标题</label><input id="bs-title" value="' + esc(b.title || '') + '"></div>' +
      '<div class="fld"><label class="fld-l">所属层级</label><select id="bs-tier">' +
        state.doc.tiers.map(t => '<option value="' + t.id + '"' + (t.id === tierOf(blockId) ? ' selected' : '') + '>' +
          t.level + ' · ' + esc(t.title) + '</option>').join('') +
      '</select></div>';
  }, () => {
    const t = document.getElementById('bs-title').value;
    const tierId = document.getElementById('bs-tier').value;
    pushUndo();
    if (t) b.title = t;
    moveBlockToTier(blockId, tierId);
    markDirty(); rerender();
  });
}
function tierOf(blockId){
  for (const tier of state.doc.tiers || []){
    if ((tier.blocks || []).some(b => b.id === blockId)) return tier.id;
  }
  return '';
}
function moveBlockToTier(blockId, targetTier){
  let block = null;
  for (const tier of state.doc.tiers || []){
    const i = (tier.blocks || []).findIndex(b => b.id === blockId);
    if (i >= 0){ block = tier.blocks.splice(i, 1)[0]; break; }
  }
  if (!block) return;
  const target = state.doc.tiers.find(t => t.id === targetTier);
  if (target) (target.blocks = target.blocks || []).push(block);
}

/* ---------- 行 / 卡片操作 ---------- */
export function moveRow(blockId, rowId, dir){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  const rows = b.rows || [];
  const i = rows.findIndex(r => r.id === rowId);
  if (i < 0) return;
  const to = i + dir;
  if (to < 0 || to >= rows.length){ toast(dir < 0 ? '已在最上一行' : '已在最下一行'); return; }
  pushUndo();
  const [r] = rows.splice(i, 1);
  rows.splice(to, 0, r);
  markDirty(); rerender();
}
export function removeRow(blockId, rowId){
  if (!confirm('删除这一行？此操作可撤销。')) return;
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  b.rows = (b.rows || []).filter(r => r.id !== rowId);
  markDirty(); rerender();
  toast('已删除该行');
}
export function moveCardTo(blockId, cardId, dir){
  const b = findBlock(state.doc, blockId);
  if (!b || !b.columns) return;
  const card = (b.cards || []).find(c => c.id === cardId);
  if (!card) return;
  const cols = b.columns.map(c => c.id);
  const i = cols.indexOf(card.columnId);
  const to = i + dir;
  if (to < 0){ toast('已在最左列'); return; }
  if (to >= cols.length){ toast('已在最右列'); return; }
  pushUndo();
  card.columnId = cols[to];
  markDirty(); rerender();
}
export function removeCard(blockId, cardId){
  if (!confirm('删除这张卡片？此操作可撤销。')) return;
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  b.cards = (b.cards || []).filter(c => c.id !== cardId);
  markDirty(); rerender();
  toast('已删除卡片');
}

/* ---------- 新增 ---------- */
export function addRow(blockId){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  const row = emptyItem();
  row.cells = {};
  (b.columns || []).forEach(c => {
    if (c.type === 'status') row.status = 'b';
    if (c.type === 'level') row.level = 'g';
  });
  (b.rows = b.rows || []).push(row);
  markDirty(); rerender();
  toast('已加一行');
}
export function addCard(blockId, columnId){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  const card = emptyItem();
  card.title = '新卡片';
  card.columnId = columnId || (b.columns[0] && b.columns[0].id);
  (b.cards = b.cards || []).push(card);
  markDirty(); rerender();
  toast('已加卡片');
}
export function addColumn(blockId){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  const n = (b.columns || []).length + 1;
  const id = 'c' + uid('x').slice(-6);
  (b.columns = b.columns || []).push({ id, title:'新列 ' + n, tone:'b' });
  markDirty(); rerender();
}
/** 表格加列：新列默认是普通文本列 */
export function addColumnToTable(blockId){
  const b = findBlock(state.doc, blockId);
  if (!b) return;
  pushUndo();
  const n = (b.columns || []).length + 1;
  const id = 'c' + uid('x').slice(-6);
  (b.columns = b.columns || []).push({ id, label:'新列 ' + n, type:'text' });
  (b.rows || []).forEach(r => { r.cells = r.cells || {}; r.cells[id] = ''; });
  markDirty(); rerender();
  toast('已加一列');
}
export function addRowTo(blockId){
  addRow(blockId);
}

/* ---------- 添加板块 ---------- */
/* ---------- 节点（里程碑）管理 ---------- */
export function openMilestoneManager(){
  const block = findMilestoneBlock();
  openModal('关键节点管理', body => {
    body.innerHTML =
      '<div class="fld"><label class="fld-l">月份（用于月度回顾归档）</label>' +
        '<input type="month" id="ms-period" value="' + periodOf() + '"></div>' +
      '<div class="fld"><label class="fld-l">节点标题</label><input id="ms-title" placeholder="例如：首批人员抵达"></div>' +
      '<div class="fld"><label class="fld-l">到期日期</label><input type="date" id="ms-due"></div>' +
      '<div class="fld"><label class="fld-l">状态</label><select id="ms-status">' +
        NODE_STATUS.map(([v,l]) => '<option value="' + v + '">' + l + '</option>').join('') +
      '</select></div>' +
      '<div class="fld"><label class="fld-l">备注</label><textarea id="ms-note" placeholder="这一节点的验收标准或卡点"></textarea></div>' +
      '<button class="btn pri" id="ms-add" style="width:100%">添加节点</button>' +
      '<div id="ms-list" style="margin-top:16px"></div>';
  }, null, '添加');
  setTimeout(() => {
    const btn = document.getElementById('ms-add');
    if (btn) btn.addEventListener('click', async () => {
      const title = document.getElementById('ms-title').value.trim();
      if (!title){ toast('请填写节点标题'); return; }
      try {
        await api('/api/milestones', {
          method:'POST',
          body: {
            regionId: state.regionId,
            title,
            period: document.getElementById('ms-period').value || periodOf(),
            dueDate: document.getElementById('ms-due').value,
            status: document.getElementById('ms-status').value,
            note: document.getElementById('ms-note').value
          }
        });
        closeModal();
        toast('已添加节点');
        await refreshMilestones(block);
      } catch (e){ toast(e.message); }
    });
    loadMilestoneList();
  }, 0);
}
function findMilestoneBlock(){
  let hit = null;
  (state.doc.tiers || []).forEach(t => (t.blocks || []).forEach(b => {
    if (b.type === 'milestones') hit = b;
  }));
  return hit;
}
async function loadMilestoneList(){
  const box = document.getElementById('ms-list');
  if (!box) return;
  try {
    const q = state.regionId ? '?region=' + encodeURIComponent(state.regionId) : '';
    const res = await api('/api/milestones' + q);
    if (!res.milestones.length){
      box.innerHTML = '<div style="font-size:12px;color:var(--ink-4);text-align:center;padding:14px">还没有节点</div>';
      return;
    }
    box.innerHTML = '<div class="ms-list">' + res.milestones.map(m =>
      '<div class="ms-item"><div style="flex:1"><div class="ms-t">' + esc(m.title) + '</div>' +
      '<div class="ms-m">' + esc(m.period) + (m.due_date ? '　到期 ' + esc(m.due_date) : '') + '</div></div>' +
      '<div class="ms-r"><button class="btn" data-del="' + esc(m.id) + '">删除</button></div></div>'
    ).join('') + '</div>';
    box.querySelectorAll('[data-del]').forEach(b => {
      b.addEventListener('click', async () => {
        if (!confirm('删除这个节点？')) return;
        await api('/api/milestones/' + b.getAttribute('data-del'), { method:'DELETE' });
        toast('已删除节点');
        loadMilestoneList();
      });
    });
  } catch (e){
    box.innerHTML = '<div style="color:var(--r-ink);font-size:12px">' + esc(e.message) + '</div>';
  }
}
/** 刷新页面上的节点列表 */
export async function refreshMilestones(){
  const list = document.querySelector('[data-ms-list]');
  if (!list) return;
  const region = state.regionId;
  try {
    const q = region ? '?region=' + encodeURIComponent(region) : '';
    const res = await api('/api/milestones' + q);
    if (!res.milestones.length){
      list.innerHTML = '<div style="font-size:12px;color:var(--ink-4);padding:10px 0">还没有节点 —— ' +
        '点上方「节点」按钮添加（每月一个，用于回顾）</div>';
      return;
    }
    list.innerHTML = res.milestones.map(m =>
      '<div class="ms-item"><div style="flex:1"><div class="ms-t">' + esc(m.title) + '</div>' +
      '<div class="ms-m">' + esc(m.period) + (m.due_date ? '　到期 ' + esc(m.due_date) : '') +
      (m.note ? '　' + esc(m.note) : '') + '</div></div>' +
      '<div class="ms-r"><span class="nd-badge ' + esc(m.status || 'n') + '">' +
      esc(nodeStatusLabel(m.status)) + '</span></div></div>'
    ).join('');
  } catch (e){
    list.innerHTML = '<div style="color:var(--r-ink);font-size:12px">' + esc(e.message) + '</div>';
  }
}
function nodeStatusLabel(v){
  const hit = NODE_STATUS.find(x => x[0] === v);
  return hit ? hit[1] : '待启动';
}

/* ---------- 属地设置（日历规则等） ---------- */
export function openRegionSettings(regionId){
  const region = state.regions.find(r => r.id === regionId);
  if (!region) return;
  const s = region.settings || {};
  const wd = s.workdays || [1,2,3,4,5];
  openModal('属地设置 · ' + region.name, body => {
    body.innerHTML =
      '<div class="fld"><label class="fld-l">名称</label><input id="rg2-name" value="' + esc(region.name) + '"></div>' +
      '<div class="fld"><label class="fld-l">时区</label><select id="rg2-tz">' +
        ['Asia/Kuala_Lumpur','Asia/Bangkok','Asia/Jakarta','Asia/Singapore','Asia/Ho_Chi_Minh',
         'Asia/Shanghai','Asia/Tokyo','Asia/Manila','Asia/Kolkata','Europe/London','America/New_York']
          .map(t => '<option' + (t === region.tz ? ' selected' : '') + '>' + t + '</option>').join('') +
      '</select></div>' +
      '<div class="fld"><label class="fld-l">每周工作日（可多选，其余为休息日）</label>' +
        '<div class="chk-list" id="rg2-wd">' +
        ['日','一','二','三','四','五','六'].map((w,i) =>
          '<label class="chk-box"><input type="checkbox" value="' + i + '"' +
          (wd.indexOf(i) >= 0 ? ' checked' : '') + '>' + w + '</label>').join('') +
        '</div></div>' +
      '<div class="fld"><label class="fld-l">节假日清单（每行一条：日期 名称，如 2026-01-01 元旦）</label>' +
        '<textarea id="rg2-hol" placeholder="2026-01-01 新年">' +
        esc((s.holidays || []).map(h => h.date + ' ' + (h.name || '')).join('\n')) + '</textarea></div>' +
      '<div style="font-size:11.5px;color:var(--ink-4)">日历上点任意一天可以临时切换工作日 / 休息日 / 节假日，' +
      '不会影响上面的常规规则。</div>';
  }, async () => {
    const name = document.getElementById('rg2-name').value.trim() || region.name;
    const tz = document.getElementById('rg2-tz').value;
    const workdays = [];
    document.querySelectorAll('#rg2-wd input:checked').forEach(i => workdays.push(+i.value));
    const holidays = [];
    document.getElementById('rg2-hol').value.split('\n').forEach(line => {
      const t = line.trim();
      if (!t) return;
      const m = t.match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/);
      if (m) holidays.push({ date: m[1], name: m[2] || '节假日' });
    });
    try {
      await api('/api/regions/' + region.id, {
        method:'PATCH',
        body: { name, tz, settings: { workdays, holidays } }
      });
      const b = await api('/api/bootstrap');
      state.regions = b.regions;
      toast('已更新属地设置');
    } catch (e){ toast(e.message); }
  }, '保存');
}

export function openAddBlock(tierId){
  const types = [
    ['status','状态灯','一句话结论 + 转为红灯的条件'],
    ['kpi','数字卡组','自动统计看板列的卡片数'],
    ['onething','核心事项','最核心的一件事与理由'],
    ['table','表格','可自定义列的清单表'],
    ['kanban','看板','按列流转的卡片看板'],
    ['calendar','日历','属地当月日历'],
    ['text','文本','自由文字段落'],
    ['milestones','关键节点','每月节点与到期回顾']
  ];
  openModal('添加板块', body => {
    body.innerHTML = types.map(([t, label, desc]) =>
      '<div class="tl-item" data-add="' + t + '" style="cursor:pointer">' +
      '<div><div class="tl-t">' + label + '</div><div class="tl-m">' + desc + '</div></div></div>'
    ).join('');
    body.querySelectorAll('[data-add]').forEach(node => {
      node.addEventListener('click', () => {
        const type = node.getAttribute('data-add');
        pushUndo();
        const tier = state.doc.tiers.find(t => t.id === tierId);
        const b = emptyBlock(type);
        if (type === 'table'){
          b.title = '新表格';
          b.columns = [
            { id:'c1', label:'事项', type:'text' },
            { id:'c2', label:'状态', type:'status' }
          ];
          b.rows = [];
        }
        if (type === 'kanban'){
          b.title = '新看板';
          b.columns = [
            { id:'c1', title:'已办结 / 已移交', tone:'g' },
            { id:'c2', title:'进行中', tone:'b' },
            { id:'c3', title:'受阻 / 待启动', tone:'a' },
            { id:'c4', title:'待决策', tone:'r' }
          ];
          b.cards = [];
        }
        if (type === 'kpi'){
          b.items = [];
        }
        tier.blocks.push(b);
        markDirty(); rerender();
        closeModal();
        toast('已添加板块');
      });
    });
  }, null);
}

/* ---------- 撤销重做 ---------- */
export function undo(){
  if (!state.undo.length){ toast('没有可撤销的操作'); return; }
  state.redo.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.undo.pop());
  markDirty(); rerender();
  toast('已撤销');
}
export function redo(){
  if (!state.redo.length){ toast('没有可恢复的操作'); return; }
  state.undo.push(JSON.stringify(state.doc));
  state.doc = JSON.parse(state.redo.pop());
  markDirty(); rerender();
  toast('已恢复');
}

/* ---------- 弹窗 ---------- */
export function openModal(title, buildBody, onOk, okText){
  let bg = document.getElementById('modal-bg');
  if (!bg){
    bg = document.createElement('div');
    bg.id = 'modal-bg';
    bg.className = 'modal-bg';
    bg.innerHTML = '<div class="modal"><div class="modal-h"></div><div class="modal-b"></div>' +
      '<div class="modal-f"><button class="btn" data-x="1">取消</button>' +
      '<button class="btn pri" data-ok="1">' + (okText || '确定') + '</button></div></div>';
    document.body.appendChild(bg);
    bg.addEventListener('click', e => { if (e.target === bg) closeModal(); });
    bg.querySelector('[data-x]').addEventListener('click', closeModal);
    bg.querySelector('[data-ok]').addEventListener('click', () => {
      if (onOk) onOk();
      closeModal();
    });
  }
  bg.querySelector('.modal-h').textContent = title;
  const body = bg.querySelector('.modal-b');
  body.innerHTML = '';
  if (buildBody) buildBody(body);
  bg.querySelector('[data-ok]').style.display = onOk ? '' : 'none';
  bg.classList.add('open');
}
export function closeModal(){
  const bg = document.getElementById('modal-bg');
  if (bg) bg.classList.remove('open');
}

/* ---------- 初始化编辑事件 ---------- */
export function initEditor(root){
  /* contenteditable 输入 */
  root.addEventListener('input', e => {
    const t = e.target;
    if (!t || !t.getAttribute) return;
    const field = t.getAttribute('data-field');
    if (!field) return;
    if (!state.editing) return;
    setByField(state.doc, field, t.innerText.replace(/\n$/, ''));
    markDirty();
  });
  root.addEventListener('paste', e => {
    if (!state.editing) return;
    e.preventDefault();
    const txt = (e.clipboardData || window.clipboardData).getData('text/plain');
    document.execCommand('insertText', false, txt);
  });
  root.addEventListener('blur', e => {
    const t = e.target;
    if (t && t.getAttribute && t.getAttribute('data-field')) rerender();
  }, true);

  refresh(root);
}
export function refresh(root){
  mountControls(root);
  bindCalendar(root);
  bindCollapse(root);
  refreshMilestones();
}
