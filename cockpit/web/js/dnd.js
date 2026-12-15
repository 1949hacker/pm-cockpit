/* ============================================================
 * 拖拽系统
 * 设计要点（针对普通人使用）：
 *  1. 拖动时所有卡片自动折叠为紧凑形态，长内容不再遮挡视线
 *  2. 跟随指针的是"幽灵卡片"，只显示标题 + 状态 + 负责人
 *  3. 落点用清晰的插入线指示，不靠猜
 *  4. 靠近容器边缘自动滚动
 *  5. 支持鼠标 / 触屏（统一走 Pointer Events）
 *  6. 键盘与按钮操作始终保留，作为可达性备选
 * ============================================================ */
import { uid } from './shared.js';

const THRESHOLD = 5;          /* 启动拖动的位移阈值（像素） */
const EDGE = 64;              /* 触发自动滚动的边缘距离 */
const SCROLL_STEP = 14;

let drag = null;
let toastTimer = null;

export function toast(msg, ms = 2400){
  let t = document.getElementById('toast');
  if (!t){ t = document.createElement('div'); t.id = 'toast'; t.className = 'toast'; document.body.appendChild(t); }
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

/* ---------- 幽灵卡片内容（紧凑） ---------- */
function buildGhost(el, kind){
  const g = document.createElement('div');
  g.className = 'drag-ghost';
  if (kind === 'card'){
    const title = (el.querySelector('.ct') || {}).textContent || '未命名卡片';
    const sub = document.createElement('div');
    sub.className = 'gg-sub';
    const owner = el.querySelector('.row.own .v');
    const badge = el.querySelector('.nd-badge');
    if (owner && owner.textContent.trim()) sub.appendChild(mkSpan(owner.textContent.trim()));
    if (badge && badge.textContent.trim()) sub.appendChild(mkSpan(badge.textContent.trim()));
    g.appendChild(document.createTextNode(title));
    if (sub.childNodes.length) g.appendChild(sub);
  } else if (kind === 'row'){
    const first = el.querySelector('td:not(.drag-col)');
    const txt = first ? (first.textContent || '').trim().slice(0, 40) : '行';
    g.appendChild(document.createTextNode(txt || '行'));
  } else {
    const h = el.querySelector('h3') || el.querySelector('.who');
    g.appendChild(document.createTextNode(h ? h.textContent.trim() : '板块'));
  }
  return g;
}
function mkSpan(t){
  const s = document.createElement('span');
  s.className = 'gg-count';
  s.textContent = t;
  return s;
}

/* ---------- 落点计算 ---------- */
function findDropTarget(x, y, kind){
  if (kind === 'card'){
    /* 优先落在看板列上 */
    const cols = Array.from(document.querySelectorAll('.kb .col'));
    for (const col of cols){
      const r = col.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom){
        const cards = Array.from(col.querySelectorAll(':scope > .card'));
        let before = null;
        for (const c of cards){
          if (c.classList.contains('drag-src')) continue;
          const cr = c.getBoundingClientRect();
          if (y < cr.top + cr.height / 2){ before = c; break; }
        }
        return { container: col, before, kind:'card', col };
      }
    }
    return null;
  }
  if (kind === 'row'){
    const rows = Array.from(document.querySelectorAll('tbody tr'));
    for (const tr of rows){
      const r = tr.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom){
        let before = null;
        for (const c of rows){
          if (c === tr || c.classList.contains('drag-src')) continue;
          const cr = c.getBoundingClientRect();
          if (y < cr.top + cr.height / 2){ before = c; break; }
        }
        return { container: tr.parentNode, before, kind:'row', row: tr };
      }
    }
    /* 落在 tbody 空白处 → 追加到末尾 */
    for (const tb of document.querySelectorAll('tbody')){
      const r = tb.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top - 20 && y <= r.bottom + 20){
        return { container: tb, before: null, kind:'row' };
      }
    }
    return null;
  }
  if (kind === 'block'){
    const blocks = Array.from(document.querySelectorAll('.blk'));
    for (const b of blocks){
      const r = b.getBoundingClientRect();
      if (x >= r.left && x <= r.right && y >= r.top && y <= r.bottom){
        let before = null;
        for (const c of blocks){
          if (c === b || c.classList.contains('drag-src')) continue;
          const cr = c.getBoundingClientRect();
          if (y < cr.top + cr.height / 2){ before = c; break; }
        }
        return { container: b.parentNode, before, kind:'block' };
      }
    }
    return null;
  }
  return null;
}

function showDropLine(target){
  hideDropLine();
  if (!target) return;
  const line = document.createElement('div');
  line.className = 'drop-line';
  if (target.kind === 'card'){
    const anchor = target.before || target.container.lastElementChild;
    const r = anchor ? anchor.getBoundingClientRect() : target.container.getBoundingClientRect();
    const top = target.before ? r.top - 3 : r.bottom + 3;
    line.style.left = (target.container.getBoundingClientRect().left + 4) + 'px';
    line.style.top = top + 'px';
    line.style.width = (target.container.getBoundingClientRect().width - 8) + 'px';
  } else if (target.kind === 'row'){
    const anchor = target.before || target.container.lastElementChild;
    const r = anchor ? anchor.getBoundingClientRect() : target.container.getBoundingClientRect();
    const top = target.before ? r.top - 2 : r.bottom + 2;
    line.style.left = r.left + 'px';
    line.style.top = top + 'px';
    line.style.width = r.width + 'px';
  } else if (target.kind === 'block'){
    const anchor = target.before || target.container.lastElementChild;
    const r = anchor ? anchor.getBoundingClientRect() : target.container.getBoundingClientRect();
    const top = target.before ? r.top - 3 : r.bottom + 3;
    line.style.left = r.left + 'px';
    line.style.top = top + 'px';
    line.style.width = r.width + 'px';
  }
  document.body.appendChild(line);
}
function hideDropLine(){
  const l = document.querySelector('.drop-line');
  if (l) l.parentNode.removeChild(l);
}

/* ---------- 自动滚动 ---------- */
function autoScroll(x, y){
  let scroller = null;
  const els = document.elementsFromPoint ? document.elementsFromPoint(x, y) : [];
  for (const el of els){
    let p = el;
    while (p && p !== document.body){
      if (p.scrollHeight > p.clientHeight + 4 &&
          (p.scrollTop + p.clientHeight < p.scrollHeight || p.scrollTop > 0)){
        const st = getComputedStyle(p);
        if (st.overflowY === 'auto' || st.overflowY === 'scroll'){ scroller = p; break; }
      }
      p = p.parentElement;
    }
    if (scroller) break;
  }
  if (!scroller) scroller = document.scrollingElement || document.documentElement;
  const r = scroller === document.scrollingElement || scroller === document.documentElement
    ? { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth }
    : scroller.getBoundingClientRect();
  if (y < r.top + EDGE) scroller.scrollTop -= SCROLL_STEP;
  else if (y > r.bottom - EDGE) scroller.scrollTop += SCROLL_STEP;
  if (x < r.left + EDGE) scroller.scrollLeft -= SCROLL_STEP;
  else if (x > r.right - EDGE) scroller.scrollLeft += SCROLL_STEP;
}

/* ---------- 启动 ---------- */
/**
 * @param {object} opts
 *   onDrop(info)  落点回调：{ kind, id, targetId, columnId, beforeId }
 */
export function initDnd(opts){
  const onDrop = opts.onDrop || function(){};

  document.addEventListener('pointerdown', function(e){
    const handle = e.target.closest && e.target.closest('[data-drag-handle]');
    if (!handle) return;
    if (e.button !== undefined && e.button !== 0) return;

    const src = handle.closest('[data-drag-kind]');
    if (!src) return;
    const kind = src.getAttribute('data-drag-kind');
    const dragId = src.getAttribute('data-drag-id');
    const fromCol = src.getAttribute('data-drag-col') || '';

    drag = {
      kind, dragId, fromCol, src, handle,
      startX: e.clientX, startY: e.clientY,
      started: false, pointerId: e.pointerId,
      ghost: null, target: null
    };

    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey);
  });

  function begin(e){
    drag.started = true;
    document.body.classList.add('dragging');
    drag.src.classList.add('drag-src');
    drag.ghost = buildGhost(drag.src, drag.kind);
    document.body.appendChild(drag.ghost);
    moveGhost(e.clientX, e.clientY);
    toast('拖动中 —— 长内容已自动收起，松手放置', 1600);
  }
  function moveGhost(x, y){
    if (!drag.ghost) return;
    drag.ghost.style.left = (x + 14) + 'px';
    drag.ghost.style.top = (y + 10) + 'px';
  }
  function onMove(e){
    if (!drag) return;
    if (!drag.started){
      const dx = Math.abs(e.clientX - drag.startX);
      const dy = Math.abs(e.clientY - drag.startY);
      if (dx < THRESHOLD && dy < THRESHOLD) return;
      begin(e);
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
    autoScroll(e.clientX, e.clientY);
    const t = findDropTarget(e.clientX, e.clientY, drag.kind);
    drag.target = t;
    /* 高亮目标列 */
    document.querySelectorAll('.col.drop-target').forEach(c => c.classList.remove('drop-target'));
    if (t && t.kind === 'card' && t.col) t.col.classList.add('drop-target');
    showDropLine(t);
  }
  function cleanup(){
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('pointercancel', onCancel);
    window.removeEventListener('keydown', onKey);
    hideDropLine();
    document.querySelectorAll('.col.drop-target').forEach(c => c.classList.remove('drop-target'));
    document.body.classList.remove('dragging');
    if (drag && drag.ghost && drag.ghost.parentNode) drag.ghost.parentNode.removeChild(drag.ghost);
    if (drag && drag.src) drag.src.classList.remove('drag-src');
    drag = null;
  }
  function onUp(e){
    if (!drag) return;
    const started = drag.started;
    const info = started ? {
      kind: drag.kind,
      id: drag.dragId,
      fromCol: drag.fromCol,
      target: drag.target ? {
        beforeId: drag.target.before ? drag.target.before.getAttribute('data-item-id') : null,
        containerId: drag.target.container ? (drag.target.container.getAttribute('data-col-id') || drag.target.container.getAttribute('data-block-id') || '') : '',
        colId: drag.target.col ? drag.target.col.getAttribute('data-col-id') : null
      } : null
    } : null;
    cleanup();
    if (info && info.target) onDrop(info);
  }
  function onCancel(){ cleanup(); }
  function onKey(e){
    if (e.key === 'Escape' && drag){ e.preventDefault(); cleanup(); toast('已取消拖动'); }
  }
}
