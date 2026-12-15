/* ============================================================
 * 主应用：API 客户端、属地切换、自动保存、历史抽屉、月度回顾
 * ============================================================ */
import { uid, periodOf, monthLabel, diffDocs, deepClone } from './shared.js';
import { state, renderAll, rerender, markDirty, pushUndo, esc } from './render.js';
import {
  initEditor, refresh, undo, redo, openModal, closeModal, toast,
  moveBlock, removeBlock, openBlockSettings, moveRow, removeRow,
  moveCardTo, removeCard, addRow, addCard, addColumn, openAddBlock,
  openMilestoneManager, openRegionSettings, refreshMilestones
} from './editor.js';
import { initDnd } from './dnd.js';
import { WM_DEFAULTS, wmContext, renderWatermark, makeWatermarkSession } from './watermark.js';

/* ---------- API ---------- */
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

/* ---------- 登录页：管理账户 / 查看密码 双通道 ---------- */
function showLogin(needsSetup){
  document.body.innerHTML =
    '<div class="login-wrap"><div class="login-card">' +
    '<h2>PM Cockpit</h2><p>项目管理驾驶舱</p>' +
    '<div class="lw-tabs">' +
      '<button class="lw-tab on" data-mode="admin">管理账户</button>' +
      '<button class="lw-tab" data-mode="viewer">查看密码</button>' +
    '</div>' +
    '<div id="lw-admin">' +
      '<label for="lw-user">用户名</label>' +
      '<input id="lw-user" type="text" autocomplete="username" value="admin">' +
      '<label for="lw-pass">密码</label>' +
      '<input id="lw-pass" type="password" autocomplete="current-password">' +
    '</div>' +
    '<div id="lw-view" style="display:none">' +
      '<label for="lw-vpass">查看密码</label>' +
      '<input id="lw-vpass" type="password" autocomplete="off">' +
      '<div style="font-size:11.5px;color:var(--ink-4);margin-top:-8px;margin-bottom:12px">' +
      '查看密码进入后为只读模式，无法修改内容</div>' +
    '</div>' +
    '<div class="err" id="lw-err"></div>' +
    '<button id="lw-go">进入</button>' +
    '</div></div>';
  const input = document.getElementById('lw-pass');
  const err = document.getElementById('lw-err');
  let mode = 'admin';

  document.querySelectorAll('.lw-tab').forEach(t => {
    t.addEventListener('click', () => {
      document.querySelectorAll('.lw-tab').forEach(x => x.classList.remove('on'));
      t.classList.add('on');
      mode = t.getAttribute('data-mode');
      document.getElementById('lw-admin').style.display = mode === 'admin' ? '' : 'none';
      document.getElementById('lw-view').style.display = mode === 'viewer' ? '' : 'none';
      err.textContent = '';
      (mode === 'admin' ? input : document.getElementById('lw-vpass')).focus();
    });
  });

  const go = async () => {
    err.textContent = '';
    const body = mode === 'admin'
      ? { mode:'admin', username: document.getElementById('lw-user').value.trim(),
          password: input.value }
      : { mode:'viewer', password: document.getElementById('lw-vpass').value };
    if (!body.password){ err.textContent = '请输入密码'; return; }
    if (mode === 'admin' && !body.username){ err.textContent = '请输入用户名'; return; }
    try {
      const res = await fetch('/api/login', {
        method:'POST', headers:{'content-type':'application/json'},
        body: JSON.stringify(body)
      });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || '密码错误');
      try {
        await boot();
      } catch (e2){
        console.error('[boot]', e2);
        err.textContent = '登录成功，但加载页面失败：' + (e2.message || e2);
      }
    } catch (e){
      err.textContent = e.message || '登录失败';
    }
  };
  document.getElementById('lw-go').addEventListener('click', go);
  ['lw-pass','lw-vpass','lw-user'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
  });
  input.focus();
}

/* ---------- 顶栏 ---------- */
function buildTopbar(){
  const bar = document.getElementById('topbar');
  const regions = state.regions;
  const isAll = !state.regionId;
  let html = '<div class="topbar-in">' +
    '<div class="brand"><span class="dot"></span>PM Cockpit<small>项目管理驾驶舱</small></div>' +
    '<div class="regions">';
  html += '<button class="rg' + (isAll ? ' on' : '') + '" data-region="">' +
          '<span class="cdot" style="background:var(--brand)"></span>总览</button>';
  regions.forEach(r => {
    html += '<button class="rg' + (!isAll && r.id === state.regionId ? ' on' : '') + '" data-region="' + esc(r.id) + '">' +
      '<span class="cdot" style="background:' + esc(r.color || '#2563eb') + '"></span>' + esc(r.name) + '</button>';
  });
  html += '<button class="rg add" data-add-region="1" title="新增属地">＋</button>';
  if (!isAll) html += '<button class="rg add" data-rg-settings="1" title="属地设置（日历规则等）">⚙</button>';
  html += '</div>';
  html += '<div class="top-sp"></div><div class="tools">';

  const canEdit = state.role === 'admin';
  const isViewer = state.role === 'viewer';
  const uname = state.username || '账户';
  const initial = uname.slice(0, 1).toUpperCase();

  /* 分组一：编辑（模式 + 撤销恢复 + 保存） */
  html += '<div class="tgroup">';
  html += '<button class="tb' + (state.editing ? ' on' : '') + '" id="tb-edit"' +
          (canEdit ? '' : ' disabled title="只读模式"') + '>' + (state.editing ? '完成' : '编辑') + '</button>';
  html += '<button class="tb mini" id="tb-undo" title="撤销 (Ctrl+Z)" disabled>↶</button>';
  html += '<button class="tb mini" id="tb-redo" title="恢复 (Ctrl+Y)" disabled>↷</button>';
  html += '<button class="tb" id="tb-save" disabled>保存</button>';
  html += '</div>';

  /* 分组二：内容（板块 / 节点） */
  html += '<div class="tgroup">';
  html += '<button class="tb" id="tb-addblk"' + (canEdit ? '' : ' disabled') + '>＋板块</button>';
  html += '<button class="tb" id="tb-ms"' + (canEdit ? '' : ' disabled') + '>节点</button>';
  html += '</div>';

  /* 分组三：回顾（历史 / 月度回顾） */
  html += '<div class="tgroup">';
  html += '<button class="tb" id="tb-history">历史</button>';
  html += '<button class="tb" id="tb-review">回顾</button>';
  html += '</div>';

  /* 分组四：输出（导出 / 水印） */
  html += '<div class="tgroup">';
  html += '<button class="tb" id="tb-export">导出</button>';
  html += '<button class="tb" id="tb-wm" title="水印设置">水印</button>';
  html += '</div>';

  /* 分组五：账户 */
  html += '<div class="tgroup">';
  html += '<button class="tb user' + (isViewer ? ' role-viewer' : '') + '" id="tb-acct" title="账户设置">' +
          '<span class="ava">' + esc(initial) + '</span>' + esc(uname) + '</button>';
  html += '<button class="tb mini" id="tb-logout" title="退出登录">退出</button>';
  html += '</div>';

  html += '</div></div>';
  bar.innerHTML = html;

  bar.querySelectorAll('[data-region]').forEach(b => {
    b.addEventListener('click', () => switchRegion(b.getAttribute('data-region')));
  });
  bar.querySelector('[data-add-region]').addEventListener('click', openAddRegion);
  const rs = bar.querySelector('[data-rg-settings]');
  if (rs) rs.addEventListener('click', () => openRegionSettings(state.regionId));
  bar.querySelector('#tb-edit').addEventListener('click', toggleEdit);
  bar.querySelector('#tb-undo').addEventListener('click', undo);
  bar.querySelector('#tb-redo').addEventListener('click', redo);
  bar.querySelector('#tb-save').addEventListener('click', saveNow);
  bar.querySelector('#tb-addblk').addEventListener('click', openAddBlockMenu);
  bar.querySelector('#tb-ms').addEventListener('click', () => {
    if (state.readOnly){ toast('总览是只读视图，请切换到具体属地'); return; }
    openMilestoneManager();
  });
  bar.querySelector('#tb-history').addEventListener('click', openHistory);
  bar.querySelector('#tb-review').addEventListener('click', openReview);
  bar.querySelector('#tb-export').addEventListener('click', openExport);
  bar.querySelector('#tb-wm').addEventListener('click', openWatermarkSettings);
  bar.querySelector('#tb-acct').addEventListener('click', openAccountSettings);
  bar.querySelector('#tb-logout').addEventListener('click', async () => {
    await api('/api/logout', { method:'POST' });
    location.reload();
  });
  updateSaveState();
}
function updateSaveState(){
  const b = document.getElementById('tb-save');
  if (!b) return;
  b.textContent = state.dirty ? '保存 ●' : '保存';
  b.classList.toggle('dirty', state.dirty);
  const u = document.getElementById('tb-undo');
  const y = document.getElementById('tb-redo');
  if (u) u.disabled = !state.undo.length;
  if (y) y.disabled = !state.redo.length;
}

/* ---------- 属地 ---------- */
async function switchRegion(id){
  if (state.dirty) await saveNow(true);
  state.regionId = id || '';
  await loadDoc();
  buildTopbar();
  renderAll(document.getElementById('content'));
  refresh(document.getElementById('content'));
}
/* 顶部「＋板块」：先选层级，再选板块类型 */
function openAddBlockMenu(){
  if (state.readOnly){ toast('总览是只读视图，请切换到具体属地'); return; }
  openModal('添加到哪一层？', body => {
    body.innerHTML = (state.doc.tiers || []).map(t =>
      '<div class="tl-item" data-tier="' + esc(t.id) + '" style="cursor:pointer">' +
      '<div><div class="tl-t">' + esc(t.level) + ' · ' + esc(t.title) + '</div>' +
      '<div class="tl-m">点击后选择板块类型</div></div></div>'
    ).join('');
    body.querySelectorAll('[data-tier]').forEach(node => {
      node.addEventListener('click', () => {
        openAddBlock(node.getAttribute('data-tier'));
      });
    });
  }, null);
}

function openAddRegion(){
  openModal('新增属地', body => {
    body.innerHTML =
      '<div class="fld"><label class="fld-l">名称</label><input id="rg-name" placeholder="例如：越南"></div>' +
      '<div class="fld"><label class="fld-l">代码（可留空）</label><input id="rg-code" placeholder="VN"></div>' +
      '<div class="fld"><label class="fld-l">时区</label><select id="rg-tz">' +
        ['Asia/Kuala_Lumpur','Asia/Bangkok','Asia/Jakarta','Asia/Singapore','Asia/Ho_Chi_Minh',
         'Asia/Shanghai','Asia/Tokyo','Asia/Manila','Asia/Kolkata','Europe/London','America/New_York']
          .map(t => '<option' + (t === 'Asia/Kuala_Lumpur' ? ' selected' : '') + '>' + t + '</option>').join('') +
      '</select></div>' +
      '<div class="fld"><label class="fld-l">每周工作日（可多选）</label>' +
        '<div class="chk-list" id="rg-wd">' +
        ['日','一','二','三','四','五','六'].map((w,i) =>
          '<label class="chk-box"><input type="checkbox" value="' + i + '"' +
          (i>=1 && i<=5 ? ' checked' : '') + '>' + w + '</label>').join('') +
        '</div></div>';
  }, async () => {
    const name = document.getElementById('rg-name').value.trim();
    if (!name){ toast('请填写属地名称'); return; }
    const wd = [];
    document.querySelectorAll('#rg-wd input:checked').forEach(i => wd.push(+i.value));
    try {
      await api('/api/regions', {
        method:'POST',
        body: {
          id: 'r' + uid('g').slice(-8),
          name, code: document.getElementById('rg-code').value.trim(),
          tz: document.getElementById('rg-tz').value,
          color: ['#2563eb','#d97706','#16a34a','#7c3aed','#0891b2','#dc2626'][state.regions.length % 6],
          settings: { workdays: wd.length ? wd : [1,2,3,4,5], holidays: [], overrides: {} }
        }
      });
      const b = await api('/api/bootstrap');
      state.regions = b.regions;
      state.regionId = name ? b.regions[b.regions.length-1].id : state.regionId;
      await loadDoc();
      buildTopbar();
      renderAll(document.getElementById('content'));
      toast('已新增属地：' + name);
    } catch (e){ toast(e.message); }
  }, '创建');
}

/* ---------- 加载与保存 ---------- */
async function loadDoc(){
  const q = state.regionId ? '?region=' + encodeURIComponent(state.regionId) : '';
  const res = await api('/api/doc' + q);
  state.doc = res.doc;
  state.rev = res.rev;
  state.lastSaved = res.updatedAt;
  state.readOnly = !!res.readOnly;
  state.dirty = false;
  state.undo.length = 0;
  state.redo.length = 0;
}
let saveTimer = null;
/* 只负责安排自动保存；置脏由 markDirty 负责，避免 markDirty→onChange→scheduleSave 循环 */
function scheduleSave(){
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => saveNow(true), 1800);
}
async function saveNow(silent){
  if (!state.dirty) { if (!silent) toast('没有需要保存的改动'); return true; }
  try {
    const res = await api('/api/doc', {
      method:'PUT',
      body: { region: state.regionId, doc: state.doc, kind:'auto' }
    });
    state.rev = res.rev;
    state.dirty = false;
    state.lastSaved = res.updatedAt;
    updateSaveState();
    if (!silent) toast('已保存');
    return true;
  } catch (e){
    toast('保存失败：' + e.message);
    return false;
  }
}
function toggleEdit(){
  if (state.role === 'viewer'){
    toast('查看密码为只读访问，无法编辑');
    return;
  }
  if (!state.editing && state.readOnly){
    toast('总览是各属地的汇总视图，不能直接编辑 —— 请先切换到具体属地');
    return;
  }
  state.editing = !state.editing;
  document.body.classList.toggle('editing', state.editing);
  buildTopbar();
  renderAll(document.getElementById('content'));
  refresh(document.getElementById('content'));
  if (state.editing){
    const hint = document.createElement('div','edit-hint',
      '编辑模式：点文字直接改；板块右上角可拖动排序或删除；' +
      '看板卡片按住 ⠿ 可拖动（跨列即改状态）；表格行首 ⠿ 可拖动排序。');
    const content = document.getElementById('content');
    content.insertBefore(hint, content.firstChild);
  }
}

/* ---------- 历史抽屉 ---------- */
async function openHistory(){
  const drawer = ensureDrawer('历史版本');
  const body = drawer.querySelector('.drawer-b');
  body.innerHTML = '<div style="color:var(--ink-4);font-size:12.5px">加载中…</div>';
  try {
    const q = state.regionId ? '?region=' + encodeURIComponent(state.regionId) : '';
    const res = await api('/api/revisions' + q);
    if (!res.revisions.length){
      body.innerHTML = '<div style="color:var(--ink-4);font-size:12.5px;padding:20px 0;text-align:center">还没有历史版本<br><br>' +
        '<span style="font-size:11.5px">每次保存会自动留档；你也可以在「回顾」里手动创建月度节点</span></div>';
      return;
    }
    const groups = new Map();
    res.revisions.forEach(r => {
      const d = (r.created_at || '').slice(0, 7);
      if (!groups.has(d)) groups.set(d, []);
      groups.get(d).push(r);
    });
    let html = '';
    for (const [period, list] of groups){
      html += '<div style="font-size:11px;font-weight:700;color:var(--ink-4);margin:12px 0 4px">' +
        monthLabel(period) + '　' + list.length + ' 个版本</div>';
      list.forEach(r => {
        const t = new Date(r.created_at);
        html += '<div class="tl-item kind-' + esc(r.kind) + '" data-rev="' + esc(r.id) + '">' +
          '<div class="tl-dot"></div><div style="flex:1">' +
          '<div class="tl-t">' + (r.label ? esc(r.label) : 'r' + r.rev) + '</div>' +
          '<div class="tl-m">' + t.toLocaleString('zh-CN') + '　·　' + esc(r.created_by || '') + '</div>' +
          '<div class="tl-a"><button class="btn" data-view="' + esc(r.id) + '">查看</button>' +
          '<button class="btn" data-restore="' + esc(r.id) + '">回滚到这里</button></div>' +
          '</div></div>';
      });
    }
    body.innerHTML = html;
    body.querySelectorAll('[data-view]').forEach(b => {
      b.addEventListener('click', () => viewRevision(b.getAttribute('data-view')));
    });
    body.querySelectorAll('[data-restore]').forEach(b => {
      b.addEventListener('click', () => restoreRevision(b.getAttribute('data-restore')));
    });
  } catch (e){
    body.innerHTML = '<div style="color:var(--r-ink)">加载失败：' + esc(e.message) + '</div>';
  }
}
async function viewRevision(id){
  const res = await api('/api/revisions/' + id);
  const r = res.revision;
  openModal('版本 r' + r.rev + ' · ' + new Date(r.createdAt).toLocaleString('zh-CN'), body => {
    body.innerHTML = '<div style="font-size:12px;color:var(--ink-4);margin-bottom:10px">这是历史快照的只读预览</div>' +
      '<div id="rev-preview" style="max-height:52vh;overflow:auto"></div>';
  }, null);
  /* 简化预览：渲染快照的层级标题与条目数量 */
  const p = document.getElementById('rev-preview');
  if (p){
    let html = '';
    (r.doc.tiers || []).forEach(t => {
      html += '<div style="font-weight:700;margin:10px 0 6px">' + esc(t.level) + ' · ' + esc(t.title) + '</div>';
      (t.blocks || []).forEach(b => {
        if (b.type === 'kanban'){
          html += '<div style="font-size:12px;color:var(--ink-3)">看板：' +
            (b.cards || []).length + ' 张卡片 · ' + (b.columns || []).length + ' 列</div>';
        } else if (b.type === 'table'){
          html += '<div style="font-size:12px;color:var(--ink-3)">表格：' +
            esc(b.title || '') + ' · ' + (b.rows || []).length + ' 行</div>';
        }
      });
    });
    p.innerHTML = html;
  }
}
async function restoreRevision(id){
  if (!confirm('回滚到这个版本？当前内容会先存为新版本，不会丢失。')) return;
  await api('/api/revisions/' + id + '/restore', { method:'POST' });
  await loadDoc();
  buildTopbar();
  renderAll(document.getElementById('content'));
  toast('已回滚');
}

/* ---------- 月度回顾 ---------- */
async function openReview(periodOverride){
  const drawer = ensureDrawer('月度回顾');
  const body = drawer.querySelector('.drawer-b');
  body.innerHTML = '<div style="color:var(--ink-4);font-size:12.5px">加载中…</div>';
  const period = periodOverride || periodOf();
  try {
    const q = '?region=' + encodeURIComponent(state.regionId || '') + '&period=' + period;
    const res = await api('/api/review' + q);
    const d = res.diff;
    const st = res.stats.byNode || {};
    let html = '<div class="fld"><label class="fld-l">回顾月份</label>' +
      '<input type="month" id="rv-period" value="' + period + '"></div>' +
      '<div style="display:flex;gap:8px;margin-bottom:16px">' +
      '<button class="btn pri" id="rv-load" style="flex:1">查看该月回顾</button>' +
      '<button class="btn" id="rv-export" style="flex:1">导出</button>' +
      '</div>';
    html += '<div class="stat-grid">' +
      '<div class="stat"><div class="v">' + (st.g || 0) + '</div><div class="l">已完成</div></div>' +
      '<div class="stat"><div class="v">' + (st.b || 0) + '</div><div class="l">进行中</div></div>' +
      '<div class="stat"><div class="v">' + (st.a || 0) + '</div><div class="l">受阻</div></div>' +
      '<div class="stat"><div class="v">' + (st.n || 0) + '</div><div class="l">待启动</div></div>' +
      '</div>';
    html += '<h4 style="font-size:13px;margin:14px 0 8px">本月关键节点</h4>';
    if (!res.milestones.length){
      html += '<div style="font-size:12.5px;color:var(--ink-4)">本月还没有节点</div>';
    } else {
      html += '<div class="ms-list">';
      res.milestones.forEach(m => {
        html += '<div class="ms-item"><div style="flex:1">' +
          '<div class="ms-t">' + esc(m.title) + '</div>' +
          '<div class="ms-m">' + esc(m.period) + (m.due_date ? '　到期 ' + esc(m.due_date) : '') +
          (m.note ? '　' + esc(m.note) : '') + '</div></div></div>';
      });
      html += '</div>';
    }
    html += '<h4 style="font-size:13px;margin:18px 0 8px">本月变化</h4><div class="diff-list">';
    d.added.forEach(x => html += '<div class="diff-row"><span class="dk add">新增</span><span class="dn">' +
      esc(x.name || x.id) + '</span></div>');
    d.removed.forEach(x => html += '<div class="diff-row"><span class="dk del">移除</span><span class="dn">' +
      esc(x.name || x.id) + '</span></div>');
    d.changed.forEach(x => html += '<div class="diff-row"><span class="dk chg">变更</span>' +
      '<span class="dn">' + esc(x.name || x.id) + '</span><span class="dd">' +
      esc(x.fieldLabel || x.field) + '：' + esc(String(x.from)) + ' → ' + esc(String(x.to)) + '</span></div>');
    if (!d.added.length && !d.removed.length && !d.changed.length){
      html += '<div style="font-size:12.5px;color:var(--ink-4)">本月还没有记录到变化</div>';
    }
    html += '</div>';
    body.innerHTML = html;

    /* 切换月份：原地重绘抽屉，不弹新窗口 */
    document.getElementById('rv-load').addEventListener('click', async () => {
      const p = document.getElementById('rv-period').value;
      if (!p){ toast('请选择月份'); return; }
      const btn = document.getElementById('rv-load');
      btn.disabled = true; btn.textContent = '加载中…';
      await openReview(p);
    });

    /* 导出：生成可打印的独立 HTML */
    document.getElementById('rv-export').addEventListener('click', async () => {
      const w = window.open('', '_blank');
      if (!w){ toast('浏览器拦截了弹窗，请允许弹出窗口'); return; }
      const rows = [];
      rows.push('月度回顾 · ' + monthLabel(period));
      rows.push('');
      rows.push('已完成 ' + (st.g||0) + '　进行中 ' + (st.b||0) +
                '　受阻 ' + (st.a||0) + '　待启动 ' + (st.n||0));
      rows.push('');
      rows.push('【本月关键节点】');
      if (!res.milestones.length) rows.push('（无）');
      res.milestones.forEach(m => {
        rows.push('· ' + m.title + (m.due_date ? '　到期 ' + m.due_date : '') +
                  (m.note ? '　' + m.note : ''));
      });
      rows.push('');
      rows.push('【本月变化】');
      if (!d.added.length && !d.removed.length && !d.changed.length) rows.push('（无）');
      d.added.forEach(x => rows.push('新增　' + (x.name || x.id)));
      d.removed.forEach(x => rows.push('移除　' + (x.name || x.id)));
      d.changed.forEach(x => rows.push('变更　' + (x.name || x.id) + '　' +
        (x.fieldLabel || x.field) + '：' + x.from + ' → ' + x.to));
      rows.push('');
      rows.push('生成时间 ' + new Date().toLocaleString('zh-CN'));
      w.document.write('<pre style="font-family:-apple-system,PingFang SC,sans-serif;' +
        'padding:32px;white-space:pre-wrap;line-height:1.7;font-size:13px;color:#16181d">' +
        esc(rows.join(String.fromCharCode(10))) + '</pre>');
      w.document.close();
    });
  } catch (e){
    body.innerHTML = '<div style="color:var(--r-ink)">加载失败：' + esc(e.message) + '</div>';
  }
}

/* ---------- 导出 ---------- */
function openExport(){
  openModal('导出', body => {
    body.innerHTML =
      '<div class="fld-h" style="margin:0 0 14px">导出为一个可直接打开的 HTML 文件（单文件、离线可读）</div>' +
      '<div class="fld"><label class="chk"><input type="checkbox" id="ex-wm" checked>' +
      '导出时保留水印（推荐，便于追溯来源）</label></div>' +
      '<div class="fld">' +
      '<button class="btn pri" id="ex-html" style="width:100%;margin-bottom:9px">导出当前属地为单文件 HTML</button>' +
      '<button class="btn" id="ex-json" style="width:100%;margin-bottom:9px">导出为 JSON</button>' +
      '<button class="btn" id="ex-print" style="width:100%">打印 / 存为 PDF</button></div>';
  }, null);
  setTimeout(() => {
    const h = document.getElementById('ex-html');
    if (h) h.addEventListener('click', async () => {
      const keepWm = document.getElementById('ex-wm').checked;
      const q = state.regionId ? '?region=' + encodeURIComponent(state.regionId) : '';
      const res = await fetch('/api/export/html' + q + (keepWm ? '&watermark=1' : ''));
      let text = await res.text();
      /* 把当前水印注入导出文件 */
      if (keepWm){
        const wm = state.watermark || {};
        if (!wm.hideForSelf || state.role !== 'admin'){
          const ctx = wmContext(wm, state.wmSession);
          const svg = renderWatermark(ctx);
          if (svg){
            const css = '<style>html,body{position:relative}' +
              '.wm-layer{position:fixed !important;inset:0;width:100%;height:100%;' +
              'pointer-events:none;z-index:9998}</style>';
            text = text.replace('</head>', css + '</head>')
                       .replace('</body>', svg + '</body>');
          }
        }
      }
      downloadText(text, 'cockpit-' + (state.regionId || 'all') + '.html', 'text/html');
      closeModal();
    });
    const j = document.getElementById('ex-json');
    if (j) j.addEventListener('click', () => {
      downloadText(JSON.stringify(state.doc, null, 2), 'cockpit.json', 'application/json');
      closeModal();
    });
    const p = document.getElementById('ex-print');
    if (p) p.addEventListener('click', () => { window.print(); closeModal(); });
  }, 0);
}
function downloadText(text, name, type){
  const blob = new Blob([text], { type: type + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
}

/* ---------- 水印 ---------- */
async function loadWatermark(){
  try {
    const res = await api('/api/settings?key=watermark');
    state.watermark = res.value ? JSON.parse(res.value) : Object.assign({}, WM_DEFAULTS);
  } catch (e){
    state.watermark = Object.assign({}, WM_DEFAULTS);
  }
  state.wmSession = makeWatermarkSession(state.username, state.role);
}
function applyWatermark(){
  const old = document.querySelector('.wm-layer');
  if (old) old.parentNode.removeChild(old);
  const wm = state.watermark || {};
  /* 「对自己隐藏水印」：仅对管理账户本人生效，其他人始终显示 */
  if (wm.hideForSelf && state.role === 'admin') return;
  const ctx = wmContext(wm, state.wmSession);
  const html = renderWatermark(ctx);
  if (!html) return;
  const box = document.createElement('div');
  box.id = 'wm-host';
  box.innerHTML = html;
  document.body.appendChild(box);
}
/* 水印设置面板（参考 WPS） */
function openWatermarkSettings(){
  const w = Object.assign({}, WM_DEFAULTS, state.watermark || {});
  const isAdmin = state.role === 'admin';
  const dis = isAdmin ? '' : ' disabled';
  const cbox = (id, on, label, tag) =>
    '<label class="chk-box"><input type="checkbox" id="' + id + '"' +
    (on ? ' checked' : '') + dis + '><span>' + label + '</span>' +
    (tag ? '<span class="chk-tag">' + tag + '</span>' : '') + '</label>';

  openModal('水印设置', body => {
    body.innerHTML =
      /* 水印内容 */
      '<div class="fld">' +
        '<label class="fld-l">水印内容</label>' +
        '<div class="fld-h">文字水印，平铺在整个页面上</div>' +
        '<input type="text" id="wm-text" value="' + esc(w.text) + '"' + dis + '>' +
      '</div>' +

      /* 访客水印 */
      '<div class="fld">' +
        '<label class="fld-l">访客水印</label>' +
        '<div class="fld-h">内容被截图和外传后可定位来源</div>' +
        '<div class="chk-list">' +
          cbox('wm-nick', w.showNickname, '访客昵称') +
          cbox('wm-id', w.showId, '访问标识') +
          cbox('wm-time', w.showTime, '访问时间') +
        '</div>' +
      '</div>' +

      /* 水印效果 */
      '<div class="fld">' +
        '<label class="fld-l">水印效果</label>' +
        '<div class="wm-preview" id="wm-preview">' +
          '<div class="page">' +
            '<div class="ln tall w-70"></div>' +
            '<div class="ln w-85"></div>' +
            '<div class="ln w-55"></div>' +
            '<div class="ln w-85"></div>' +
            '<div class="ln w-40"></div>' +
          '</div>' +
        '</div>' +
        '<div class="rng-row">' +
          '<span class="rng-label">透明度</span>' +
          '<input type="range" class="rng" id="wm-opacity" min="5" max="100" value="' + Math.round(w.opacity * 100) + '">' +
          '<span class="rng-val" id="wm-opacity-val">' + Math.round(w.opacity * 100) + '%</span>' +
        '</div>' +
      '</div>' +

      /* 其他设置 */
      '<div class="fld">' +
        '<label class="fld-l">其他设置</label>' +
        '<div class="chk-stack">' +
          '<label class="chk"><input type="checkbox" id="wm-enabled"' + (w.enabled ? ' checked' : '') + dis + '>启用水印</label>' +
          '<label class="chk"><input type="checkbox" id="wm-hideself"' + (w.hideForSelf ? ' checked' : '') + dis + '>对自己隐藏水印</label>' +
        '</div>' +
        '<div class="fld-h" style="margin:7px 0 0">仅你本人看不到；其他人打开仍会看到水印</div>' +
      '</div>' +
      (isAdmin ? '' : '<div class="fld-h">只读模式下无法修改水印设置</div>');
  }, async () => {
    if (!isAdmin) return;
    const nw = {
      text: document.getElementById('wm-text').value,
      showNickname: document.getElementById('wm-nick').checked,
      showId: document.getElementById('wm-id').checked,
      showTime: document.getElementById('wm-time').checked,
      opacity: (+document.getElementById('wm-opacity').value) / 100,
      enabled: document.getElementById('wm-enabled').checked,
      hideForSelf: document.getElementById('wm-hideself').checked
    };
    state.watermark = nw;
    await api('/api/settings', { method:'PUT', body:{ key:'watermark', value: JSON.stringify(nw) } });
    applyWatermark();
    toast('水印设置已保存');
  }, '确定');
  /* 实时预览 */
  setTimeout(() => {
    const preview = document.getElementById('wm-preview');
    const slider = document.getElementById('wm-opacity');
    const val = document.getElementById('wm-opacity-val');
    if (!preview) return;
    const draw = () => {
      const cur = {
        enabled: document.getElementById('wm-enabled').checked,
        text: document.getElementById('wm-text').value,
        showNickname: document.getElementById('wm-nick').checked,
        showId: document.getElementById('wm-id').checked,
        showTime: document.getElementById('wm-time').checked,
        opacity: (+slider.value) / 100
      };
      if (val) val.textContent = slider.value + '%';
      const ctx = wmContext(cur, state.wmSession);
      /* 保留页面骨架，只换水印层 */
      const page = preview.querySelector('.page');
      const svg = renderWatermark(ctx, { mode:'preview' });
      preview.querySelectorAll('.wm-svg').forEach(n => n.remove());
      if (svg){
        const holder = document.createElement('div');
        holder.innerHTML = svg;
        const node = holder.firstElementChild;
        if (node) preview.appendChild(node);
      }
      preview.style.background = ctx.enabled ? '#fff' : '#f8fafc';
    };
    if (slider) slider.addEventListener('input', draw);
    const box = document.getElementById('wm-text');
    if (box) box.addEventListener('input', draw);
    preview.parentNode.querySelectorAll('input[type=checkbox]').forEach(el => {
      el.addEventListener('change', draw);
    });
    draw();
  }, 0);
}

/* ---------- 账户设置 ---------- */
async function openAccountSettings(){
  let info = { username: state.username };
  try { info = await api('/api/account'); } catch (e){}
  openModal('账户设置', body => {
    body.innerHTML =
      '<div class="fld"><label class="fld-l">登录账户</label>' +
        '<input id="ac-user" value="' + esc(info.username || '') + '"></div>' +
      '<div class="fld"><label class="fld-l">修改管理密码</label>' +
        '<input id="ac-cur" type="password" placeholder="当前密码" autocomplete="current-password">' +
        '<input id="ac-new" type="password" placeholder="新密码（至少 4 位）" autocomplete="new-password" style="margin-top:7px">' +
        '<button class="btn" id="ac-save-pw" style="width:100%;margin-top:8px">更新管理密码</button></div>' +
      '<div class="fld"><label class="fld-l">修改查看密码</label>' +
        '<input id="ac-vcur" type="password" placeholder="当前查看密码" autocomplete="off">' +
        '<input id="ac-vnew" type="password" placeholder="新查看密码（至少 4 位）" autocomplete="off" style="margin-top:7px">' +
        '<button class="btn" id="ac-save-vpw" style="width:100%;margin-top:8px">更新查看密码</button></div>' +
      '<div style="font-size:11.5px;color:var(--ink-4);border-top:1px dashed var(--line);padding-top:10px">' +
      '当前身份：' + esc(state.username) + '（' + (state.role === 'admin' ? '管理账户 · 可编辑' : '访客 · 只读') + '）</div>';
  }, null);
  setTimeout(() => {
    const su = document.getElementById('ac-save-pw');
    if (su) su.addEventListener('click', async () => {
      try {
        await api('/api/account/password', {
          method:'POST',
          body:{ currentPassword: document.getElementById('ac-cur').value,
                 newPassword: document.getElementById('ac-new').value }
        });
        toast('管理密码已更新');
        document.getElementById('ac-cur').value = '';
        document.getElementById('ac-new').value = '';
      } catch (e){ toast(e.message); }
    });
    const sv = document.getElementById('ac-save-vpw');
    if (sv) sv.addEventListener('click', async () => {
      try {
        await api('/api/account/view-password', {
          method:'POST',
          body:{ currentPassword: document.getElementById('ac-vcur').value,
                 newPassword: document.getElementById('ac-vnew').value }
        });
        toast('查看密码已更新');
        document.getElementById('ac-vcur').value = '';
        document.getElementById('ac-vnew').value = '';
      } catch (e){ toast(e.message); }
    });
  }, 0);
}

/* ---------- 抽屉 ---------- */
function ensureDrawer(title){
  let d = document.getElementById('drawer');
  if (!d){
    d = document.createElement('aside');
    d.id = 'drawer';
    d.className = 'drawer';
    d.innerHTML = '<div class="drawer-h"><h3></h3><button class="x">✕</button></div>' +
                  '<div class="drawer-b"></div>';
    document.body.appendChild(d);
    d.querySelector('.x').addEventListener('click', () => d.classList.remove('open'));
  }
  d.querySelector('h3').textContent = title;
  d.classList.add('open');
  return d;
}

/* ---------- 拖放落地 ---------- */
function handleDrop(info){
  if (!info.target) return;
  const doc = state.doc;
  pushUndo();
  if (info.kind === 'card'){
    /* info.id 是卡片 ID，需要反查它属于哪个看板板块 */
    const b = findOwnerBlock(doc, 'cards', info.id);
    if (!b) return;
    const card = (b.cards || []).find(c => c.id === info.id);
    if (!card) return;
    const newCol = info.target.colId;
    if (newCol && newCol !== card.columnId){
      card.columnId = newCol;
      toast('已移动到「' + (colTitle(b, newCol)) + '」');
    }
    reorderWithin(b, card, info.target.beforeId);
  } else if (info.kind === 'row'){
    const b = findOwnerBlock(doc, 'rows', info.id);
    if (!b) return;
    const row = (b.rows || []).find(r => r.id === info.id);
    if (!row) return;
    reorderWithin(b, row, info.target.beforeId);
  } else if (info.kind === 'block'){
    const tier = doc.tiers.find(t => (t.blocks || []).some(b => b.id === info.id));
    if (!tier) return;
    const idx = tier.blocks.findIndex(b => b.id === info.id);
    const [blk] = tier.blocks.splice(idx, 1);
    let to = tier.blocks.length;
    if (info.target.beforeId){
      const bi = tier.blocks.findIndex(b => b.id === info.target.beforeId);
      if (bi >= 0) to = bi;
    }
    tier.blocks.splice(to, 0, blk);
  }
  markDirty();
  rerender();
  scheduleSave();
}
function findBlockById(doc, blockId){
  let hit = null;
  (doc.tiers || []).forEach(t => (t.blocks || []).forEach(b => { if (b.id === blockId) hit = b; }));
  return hit;
}
/** 反查某个卡片 / 行所属的板块 */
function findOwnerBlock(doc, listName, itemId){
  let hit = null;
  (doc.tiers || []).forEach(t => (t.blocks || []).forEach(b => {
    const list = b[listName] || [];
    if (list.some(x => x.id === itemId)) hit = b;
  }));
  return hit;
}
function colTitle(b, colId){
  const c = (b.columns || []).find(x => x.id === colId);
  return c ? c.title : '目标列';
}
function reorderWithin(b, item, beforeId){
  const list = b.cards || b.rows || [];
  const idx = list.findIndex(x => x.id === item.id);
  if (idx < 0) return;
  const [obj] = list.splice(idx, 1);
  let to = list.length;
  if (beforeId){
    const bi = list.findIndex(x => x.id === beforeId);
    if (bi >= 0) to = bi;
  }
  list.splice(to, 0, obj);
}

/* ---------- 启动 ---------- */
async function boot(){
  const b = await api('/api/bootstrap');
  if (!b.authenticated){ showLogin(b.needsSetup); return; }
  state.regions = b.regions || [];
  state.role = b.user.role || 'admin';
  state.username = b.user.username;
  document.body.classList.toggle('viewer', state.role === 'viewer');
  if (!state.regionId && state.regions.length) state.regionId = '';
  document.body.innerHTML = '<header class="topbar" id="topbar"></header><main class="wrap" id="content"></main>' +
    '<div class="foot">PM Cockpit Cloud · 数据存于你自己的服务器 · ' +
    '<a href="https://hackerbs.com" target="_blank">hackerbs.com</a></div>';
  await loadDoc();
  await loadWatermark();
  buildTopbar();
  renderAll(document.getElementById('content'));
  initEditor(document.getElementById('content'));
  applyWatermark();

  initDnd({ onDrop: handleDrop });

  /* 自动保存 */
  state.onChange = () => { updateSaveState(); scheduleSave(); };

  /* 快捷键 */
  document.addEventListener('keydown', e => {
    const k = (e.key || '').toLowerCase();
    if (e.ctrlKey || e.metaKey){
      if (k === 's'){ e.preventDefault(); saveNow(); }
      else if (k === 'z' && !e.shiftKey){ e.preventDefault(); undo(); }
      else if (k === 'y' || (k === 'z' && e.shiftKey)){ e.preventDefault(); redo(); }
    }
  });
  window.addEventListener('beforeunload', e => {
    if (state.dirty){ e.preventDefault(); e.returnValue = ''; }
  });
}

/* 调试出口：便于自动化测试读取内部状态 */
window.__cockpit = state;

boot().catch(e => {
  document.body.innerHTML = '<div style="padding:40px;text-align:center;color:#b91c1c">' +
    '加载失败：' + esc(e.message) + '</div>';
});
