/* ============================================================
 * API 路由层（Web 标准 API，无框架依赖）
 * 同一份代码跑在 Cloudflare Workers 与 Node 上。
 * ============================================================ */
import { Repo } from './db.js';
import {
  hashPassword, verifyPassword, newToken, tokenHash, sessionExpiry,
  parseCookies, cookieHeader, loginBlocked, noteFail, clearFail
} from './auth.js';
import {
  emptyDoc, emptyBlock, emptyItem, uid, nowISO, deepClone,
  diffDocs, docForRegion, periodOf, monthlyStats, mergeDocs, resolveKpis
} from '../../web/js/shared.js';

const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8' };

function json(data, status = 200, extraHeaders = {}){
  return new Response(JSON.stringify(data), { status, headers: { ...JSON_HEADERS, ...extraHeaders } });
}
function err(msg, status = 400){ return json({ error: msg }, status); }

export class Api {
  constructor(env){
    this.env = env;
    this.repo = new Repo(env.STORE);
    this.ready = false;
  }
  async init(){
    if (this.ready) return;
    await this.env.STORE.init();
    await this.ensureBootstrap();
    this.ready = true;
  }
  async ensureBootstrap(){
    const repo = this.repo;
    /* 首次启动：建默认工作空间 + 默认用户 */
    let ws = await repo.getWorkspaceBySlug('default');
    if (!ws){
      const wsId = await repo.createWorkspace('我的驾驶舱', 'default');
      ws = await repo.getWorkspace(wsId);
    }
    const users = await repo.listUsers();
    if (!users.length){
      /* 默认管理账户：admin / admin（登录后可改） */
      const initAdmin = this.env.INIT_ADMIN_PASSWORD || 'admin';
      const initAdminName = this.env.INIT_ADMIN_USER || 'admin';
      await repo.createUser(initAdminName, hashPassword(initAdmin), 'admin');
      /* 默认查看密码：123456（登录后可改） */
      const initView = this.env.INIT_VIEW_PASSWORD || '123456';
      await repo.setSetting('default', 'view_password', hashPassword(initView));
    }
    /* 默认属地：马来西亚、泰国（可删可增） */
    let regions = await repo.listRegions(ws.id);
    if (!regions.length){
      await repo.createRegion(ws.id, {
        id: 'my', name: '马来西亚', code: 'MY', color: '#2563eb',
        tz: 'Asia/Kuala_Lumpur', sortOrder: 0,
        settings: { workdays: [1,2,3,4,5], holidays: [], overrides: {} }
      });
      await repo.createRegion(ws.id, {
        id: 'th', name: '泰国', code: 'TH', color: '#d97706',
        tz: 'Asia/Bangkok', sortOrder: 1,
        settings: { workdays: [1,2,3,4,5], holidays: [], overrides: {} }
      });
      regions = await repo.listRegions(ws.id);
    }
    /* 种子文档：每个属地只初始化一次（用标记位保证幂等） */
    for (const r of regions){
      const flag = 'seeded:' + r.id;
      const seeded = await repo.getSetting(ws.id, flag);
      if (seeded) continue;
      const doc = await repo.getDoc(ws.id, r.id);
      if (!doc){
        const content = JSON.stringify(await this.seedDoc(r));
        await repo.saveDoc(ws.id, r.id, content, 0, 'system');
      }
      await repo.setSetting(ws.id, flag, '1');
    }
  }
  async seedDoc(region){
    let seed = this.env.SEED_DOC;
    if (!seed && this.env.GET_SEED){
      try { seed = await this.env.GET_SEED(); } catch (_) { seed = ''; }
    }
    if (seed){
      try {
        const d = typeof seed === 'string' ? JSON.parse(seed) : seed;
        return d;
      } catch (_) {}
    }
    return emptyDoc();
  }

  /* ---------- 会话解析 ---------- */
  async currentUser(req){
    const cookies = parseCookies(req.headers.get('cookie'));
    const tok = cookies['cockpit_session'];
    if (!tok) return null;
    const sess = await this.repo.getSession(tokenHash(tok));
    if (!sess) return null;
    /* viewer 会话不绑定具体用户，用一个虚拟用户对象 */
    if (sess.role === 'viewer'){
      return { id:'viewer', username:'访客', role:'viewer' };
    }
    const user = await this.repo.getUser(sess.user_id);
    if (user) user.role = sess.role || 'admin';
    return user;
  }
  async requireWs(req){
    const user = await this.currentUser(req);
    if (!user) return { error: err('未登录', 401) };
    const ws = await this.repo.getWorkspaceBySlug('default');
    if (!ws) return { error: err('工作空间不存在', 500) };
    return { user, ws, role: user.role || 'admin' };
  }

  /* ---------- 主路由 ---------- */
  async handle(req){
    await this.init();
    const url = new URL(req.url);
    const p = url.pathname;
    const method = req.method.toUpperCase();

    /* 公开路由 */
    if (p === '/api/bootstrap' && method === 'GET') return this.bootstrap(req);
    if (p === '/api/login' && method === 'POST') return this.login(req);
    if (p === '/api/health') return json({ ok: true, ts: nowISO() });

    /* 其余需登录 */
    const auth = await this.requireWs(req);
    if (auth.error) return auth.error;
    const { user, ws, role } = auth;
    const isAdmin = role === 'admin';

    /* 登出不受只读限制 */
    if (p === '/api/logout' && method === 'POST'){
      const cookies = parseCookies(req.headers.get('cookie'));
      const tok = cookies['cockpit_session'];
      if (tok) await this.repo.deleteSession(tokenHash(tok));
      return json({ ok: true }, 200, { 'set-cookie': cookieHeader('cockpit_session', '', { maxAge: 0, secure: this.isHttps(req) }) });
    }

    /* 写操作一律要求管理账户（查看密码为只读） */
    const writeOps = ['PUT','POST','PATCH','DELETE'];
    if (writeOps.includes(method) && !isAdmin){
      return err('查看密码为只读访问，无法修改内容', 403);
    }

    if (p === '/api/regions' && method === 'GET') return this.listRegions(ws);
    if (p === '/api/regions' && method === 'POST') return this.createRegion(req, ws);
    if (p.startsWith('/api/regions/') && method === 'PATCH'){
      const id = p.split('/')[3];
      const body = await req.json();
      const r = await this.repo.updateRegion(ws.id, id, body);
      return r ? json({ region: this.regionOut(r) }) : err('属地不存在', 404);
    }
    if (p.startsWith('/api/regions/') && method === 'DELETE'){
      const id = p.split('/')[3];
      await this.repo.deleteRegion(ws.id, id);
      return json({ ok: true });
    }

    if (p === '/api/doc' && method === 'GET'){
      const region = url.searchParams.get('region') || '';
      /* 总览：把各属地文档聚合成一份只读视图 */
      if (!region){
        const regions = await this.repo.listRegions(ws.id);
        const docs = [], labels = [];
        let latest = null, maxRev = 0;
        for (const rg of regions){
          const row = await this.repo.getDoc(ws.id, rg.id);
          if (!row) continue;
          docs.push(JSON.parse(row.content));
          labels.push(rg.name);
          if (!latest || row.updated_at > latest) latest = row.updated_at;
          if (row.rev > maxRev) maxRev = row.rev;
        }
        if (!docs.length) return err('还没有任何属地内容', 404);
        return json({
          region: '', rev: maxRev, updatedAt: latest,
          readOnly: true,
          doc: mergeDocs(docs, labels)
        });
      }
      const doc = await this.repo.getDoc(ws.id, region);
      if (!doc) return err('文档不存在', 404);
      return json({
        region,
        rev: doc.rev,
        updatedAt: doc.updated_at,
        doc: JSON.parse(doc.content)
      });
    }
    if (p === '/api/doc' && method === 'PUT'){
      const body = await req.json();
      return this.saveDoc(body, ws, user);
    }

    if (p === '/api/revisions' && method === 'GET'){
      const region = url.searchParams.get('region') || '';
      /* region 为空（总览）时列出全部属地的版本 */
      const list = region
        ? await this.repo.listRevisions(ws.id, region, 200)
        : await this.repo.listRevisionsAll(ws.id, 200);
      return json({ revisions: list });
    }
    if (p.startsWith('/api/revisions/') && method === 'GET'){
      const id = p.split('/')[3];
      const r = await this.repo.getRevision(id);
      if (!r) return err('版本不存在', 404);
      return json({ revision: { id:r.id, region:r.region_id, rev:r.rev, label:r.label, kind:r.kind, createdAt:r.created_at, doc: JSON.parse(r.content) } });
    }
    if (p.startsWith('/api/revisions/') && method === 'POST' && p.endsWith('/restore')){
      const id = p.split('/')[3];
      const r = await this.repo.getRevision(id);
      if (!r) return err('版本不存在', 404);
      const cur = await this.repo.getDoc(ws.id, r.region_id);
      const nextRev = (cur ? cur.rev : 0) + 1;
      await this.repo.saveDoc(ws.id, r.region_id, r.content, nextRev, user.id);
      await this.repo.addRevision({
        id: uid('rev'), wsId: ws.id, regionId: r.region_id, rev: nextRev,
        label: '回滚自 r' + r.rev, kind: 'restore', content: r.content,
        createdAt: nowISO(), createdBy: user.username
      });
      return json({ ok: true, rev: nextRev });
    }

    if (p === '/api/milestones' && method === 'GET'){
      const region = url.searchParams.get('region') || '';
      const list = await this.repo.listMilestones(ws.id, region);
      return json({ milestones: list });
    }
    if (p === '/api/milestones' && method === 'POST'){
      const body = await req.json();
      const ts = nowISO();
      const id = uid('ms');
      await this.repo.createMilestone({
        id, wsId: ws.id, regionId: body.regionId || '',
        title: body.title || '未命名节点', period: body.period || periodOf(),
        dueDate: body.dueDate || '', status: body.status || 'n',
        note: body.note || '', rev: body.rev || 0, createdAt: ts, updatedAt: ts
      });
      return json({ ok: true, id });
    }
    if (p.startsWith('/api/milestones/') && (method === 'PATCH' || method === 'DELETE')){
      const id = p.split('/')[3];
      if (method === 'DELETE'){
        await this.repo.deleteMilestone(ws.id, id);
        return json({ ok: true });
      }
      const body = await req.json();
      const m = await this.repo.updateMilestone(ws.id, id, body);
      return m ? json({ milestone: m }) : err('节点不存在', 404);
    }

    if (p === '/api/review' && method === 'GET'){
      const region = url.searchParams.get('region') || '';
      const period = url.searchParams.get('period') || periodOf();
      return this.review(ws, region, period);
    }

    if (p === '/api/diff' && method === 'GET'){
      const a = url.searchParams.get('a'), b = url.searchParams.get('b');
      const ra = await this.repo.getRevision(a), rb = await this.repo.getRevision(b);
      if (!ra || !rb) return err('版本不存在', 404);
      return json({ diff: diffDocs(JSON.parse(ra.content), JSON.parse(rb.content)) });
    }

    if (p === '/api/export/html' && method === 'GET'){
      const region = url.searchParams.get('region') || '';
      let doc;
      if (region){
        const row = await this.repo.getDoc(ws.id, region);
        if (!row) return err('文档不存在', 404);
        doc = JSON.parse(row.content);
      } else {
        /* 总览：与文档接口一致，聚合各属地 */
        const regions = await this.repo.listRegions(ws.id);
        const docs = [], labels = [];
        for (const rg of regions){
          const row = await this.repo.getDoc(ws.id, rg.id);
          if (!row) continue;
          docs.push(JSON.parse(row.content));
          labels.push(rg.name);
        }
        if (!docs.length) return err('没有可导出的内容', 404);
        doc = mergeDocs(docs, labels);
      }
      return this.exportHtml(doc);
    }

    if (p === '/api/backup' && method === 'POST'){
      const { runBackup } = await import('./backup.js');
      try {
        const result = await runBackup(this.env);
        return json(result);
      } catch (e){
        return err('备份失败：' + (e && e.message || e), 500);
      }
    }
    if (p === '/api/account' && method === 'GET'){
      return this.accountSettings(req, ws, user, role);
    }
    if (p === '/api/account/password' && method === 'POST'){
      return this.changeAdminPassword(req, user);
    }
    if (p === '/api/account/view-password' && method === 'POST'){
      return this.changeViewPassword(req);
    }
    if (p === '/api/account/username' && method === 'POST'){
      return this.changeUsername(req, user);
    }

    if (p === '/api/settings' && method === 'GET'){
      const key = url.searchParams.get('key') || '';
      const v = await this.repo.getSetting(ws.id, key);
      return json({ value: v });
    }
    if (p === '/api/settings' && method === 'PUT'){
      const body = await req.json();
      await this.repo.setSetting(ws.id, body.key, body.value);
      return json({ ok: true });
    }

    return err('接口不存在: ' + p, 404);
  }

  /** 取站点样式表（导出单文件时内联） */
  async getCss(){
    if (this._css) return this._css;
    let css = this.env.INLINE_CSS || '';
    if (!css && this.env.GET_CSS){
      try { css = await this.env.GET_CSS(); } catch (_) { css = ''; }
    }
    this._css = css || '';
    return this._css;
  }

  isHttps(req){
    if (this.env.FORCE_SECURE_COOKIE === '1') return true;
    const proto = req.headers.get('x-forwarded-proto');
    return proto === 'https';
  }

  regionOut(r){
    let settings = {};
    try { settings = JSON.parse(r.settings || '{}'); } catch (_) {}
    return {
      id: r.id, name: r.name, code: r.code, color: r.color, tz: r.tz,
      sortOrder: r.sort_order, settings
    };
  }

  async bootstrap(req){
    const user = await this.currentUser(req);
    if (!user){
      const users = await this.repo.listUsers();
      return json({
        authenticated: false,
        needsSetup: users.length === 0
      });
    }
    const ws = await this.repo.getWorkspaceBySlug('default');
    const regions = await this.repo.listRegions(ws.id);
    return json({
      authenticated: true,
      user: { username: user.username, role: user.role || 'admin' },
      workspace: { id: ws.id, name: ws.name },
      regions: regions.map(r => this.regionOut(r))
    });
  }

  async login(req){
    const ip = req.headers.get('cf-connecting-ip') || req.headers.get('x-forwarded-for') || 'local';
    if (loginBlocked(ip)) return err('尝试次数过多，请 15 分钟后再试', 429);
    let body;
    try { body = await req.json(); } catch (_) { return err('请求格式错误', 400); }
    const pw = String(body.password || '');
    const mode = body.mode === 'viewer' ? 'viewer' : 'admin';

    if (mode === 'viewer'){
      /* 查看密码：与设置项比对，只读进入 */
      const stored = await this.repo.getSetting('default', 'view_password');
      if (!stored || !verifyPassword(pw, stored)){
        noteFail(ip);
        return err('查看密码错误', 401);
      }
      clearFail(ip);
      const raw = newToken();
      await this.repo.createSession(tokenHash(raw), 'viewer', sessionExpiry(), 'viewer');
      return json({ ok: true, username: '访客', role: 'viewer' }, 200, {
        'set-cookie': cookieHeader('cockpit_session', raw, {
          maxAge: 30 * 86400000, secure: this.isHttps(req)
        })
      });
    }

    /* 管理账户：用户名 + 密码 */
    const username = String(body.username || '').trim();
    if (!username){
      noteFail(ip);
      return err('请输入用户名', 400);
    }
    const user = await this.repo.getUserByName(username);
    if (!user || !verifyPassword(pw, user.pass_hash)){
      noteFail(ip);
      return err('用户名或密码错误', 401);
    }
    clearFail(ip);
    const raw = newToken();
    await this.repo.createSession(tokenHash(raw), user.id, sessionExpiry(), 'admin');
    return json({ ok: true, username: user.username, role: 'admin' }, 200, {
      'set-cookie': cookieHeader('cockpit_session', raw, {
        maxAge: 30 * 86400000, secure: this.isHttps(req)
      })
    });
  }

  /* ---------- 账户设置：改管理密码 / 改查看密码 ---------- */
  async accountSettings(req, ws, user, role){
    if (role !== 'admin') return err('只有管理账户可以修改', 403);
    const viewPass = await this.repo.getSetting('default', 'view_password');
    return json({
      username: user.username,
      hasViewPassword: !!viewPass
    });
  }
  async changeAdminPassword(req, user){
    let body;
    try { body = await req.json(); } catch (_) { return err('请求格式错误', 400); }
    const current = String(body.currentPassword || '');
    const next = String(body.newPassword || '');
    if (!next || next.length < 4) return err('新密码至少 4 位', 400);
    const row = await this.repo.getUser(user.id);
    if (!row || !verifyPassword(current, row.pass_hash)) return err('当前密码错误', 401);
    await this.repo.updateUserPassword(user.id, hashPassword(next));
    return json({ ok: true });
  }
  async changeViewPassword(req){
    let body;
    try { body = await req.json(); } catch (_) { return err('请求格式错误', 400); }
    const current = String(body.currentPassword || '');
    const next = String(body.newPassword || '');
    if (!next || next.length < 4) return err('新密码至少 4 位', 400);
    const stored = await this.repo.getSetting('default', 'view_password');
    if (stored && !verifyPassword(current, stored)) return err('当前查看密码错误', 401);
    await this.repo.setSetting('default', 'view_password', hashPassword(next));
    return json({ ok: true });
  }
  async changeUsername(req, user){
    let body;
    try { body = await req.json(); } catch (_) { return err('请求格式错误', 400); }
    const next = String(body.username || '').trim();
    if (!/^[A-Za-z0-9_.-]{3,32}$/.test(next)) return err('用户名 3-32 位，只能用字母数字 _ . -', 400);
    const exist = await this.repo.getUserByName(next);
    if (exist && exist.id !== user.id) return err('该用户名已被占用', 409);
    await this.repo.updateUsername(user.id, next);
    return json({ ok: true, username: next });
  }

  async listRegions(ws){
    const regions = await this.repo.listRegions(ws.id);
    return json({ regions: regions.map(r => this.regionOut(r)) });
  }

  async createRegion(req, ws){
    const body = await req.json();
    const id = body.id || uid('rg');
    const exist = await this.repo.getRegion(ws.id, id);
    if (exist) return err('属地 ID 已存在', 409);
    await this.repo.createRegion(ws.id, {
      id, name: body.name || '新属地', code: body.code || '', color: body.color || '#2563eb',
      tz: body.tz || 'Asia/Kuala_Lumpur', sortOrder: body.sortOrder ?? (Date.now() % 100000),
      settings: body.settings || { workdays: [1,2,3,4,5], holidays: [], overrides: {} }
    });
    await this.repo.saveDoc(ws.id, id, JSON.stringify(emptyDoc()), 0, 'system');
    const r = await this.repo.getRegion(ws.id, id);
    return json({ region: this.regionOut(r) });
  }

  async saveDoc(body, ws, user){
    const regionId = body.region || '';
    if (!regionId) return err('缺少 region', 400);
    const region = await this.repo.getRegion(ws.id, regionId);
    if (!region) return err('属地不存在', 404);
    const doc = body.doc;
    if (!doc || typeof doc !== 'object') return err('文档格式错误', 400);
    const cur = await this.repo.getDoc(ws.id, regionId);
    const nextRev = (cur ? cur.rev : 0) + 1;
    const content = JSON.stringify(doc);
    const ts = await this.repo.saveDoc(ws.id, regionId, content, nextRev, user.id);
    /* 版本历史：手动里程碑留档，其余按频率自动留档 */
    const kind = body.kind || 'auto';
    if (kind !== 'ephemeral'){
      await this.repo.addRevision({
        id: uid('rev'), wsId: ws.id, regionId, rev: nextRev,
        label: body.label || '', kind, content, createdAt: ts, createdBy: user.username
      });
      await this.repo.pruneRevisions(ws.id, regionId, 500);
    }
    return json({ ok: true, rev: nextRev, updatedAt: ts });
  }

  async review(ws, regionId, period){
    let doc;
    if (regionId){
      const docRow = await this.repo.getDoc(ws.id, regionId);
      doc = docRow ? JSON.parse(docRow.content) : emptyDoc();
    } else {
      /* 总览：聚合各属地文档 */
      const regions = await this.repo.listRegions(ws.id);
      const docs = [], labels = [];
      for (const rg of regions){
        const row = await this.repo.getDoc(ws.id, rg.id);
        if (!row) continue;
        docs.push(JSON.parse(row.content));
        labels.push(rg.name);
      }
      doc = mergeDocs(docs, labels);
    }
    const milestones = await this.repo.listMilestones(ws.id, regionId);
    const inPeriod = milestones.filter(m => m.period === period);

    /* 取该期间起点与终点的修订做语义 diff */
    const revs = await this.repo.listRevisions(ws.id, regionId, 500);
    const periodEnd = period + '-32';
    const periodStart = period + '-00';
    const inRange = revs.filter(r => r.created_at >= periodStart && r.created_at <= periodEnd);
    let diff = { added: [], removed: [], changed: [] };
    if (inRange.length >= 2){
      const newest = await this.repo.getRevision(inRange[0].id);
      const oldest = await this.repo.getRevision(inRange[inRange.length - 1].id);
      if (newest && oldest) diff = diffDocs(JSON.parse(oldest.content), JSON.parse(newest.content));
    } else if (inRange.length === 1){
      const only = await this.repo.getRevision(inRange[0].id);
      const prev = revs.find(r => r.created_at < inRange[0].created_at);
      if (only && prev){
        const p = await this.repo.getRevision(prev.id);
        if (p) diff = diffDocs(JSON.parse(p.content), JSON.parse(only.content));
      }
    }
    const stats = monthlyStats(doc, period);
    return json({
      region: regionId, period,
      stats,
      milestones: inPeriod,
      diff,
      kpis: resolveKpis(doc)
    });
  }

  async exportHtml(doc){
    /* 导出为独立可打开的单文件：内联 CSS + 结构化内容 */
    const css = await this.getCss();
    /* 把派生指标（KPI 数值）一并带出，导出文件才能显示数字 */
    const exportDoc = Object.assign({}, doc, { _kpis: resolveKpis(doc) });
    const payload = JSON.stringify(exportDoc).replace(/</g, '\\u003c');
    const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${esc(doc.workspace && doc.workspace.title || 'PM Cockpit')}</title>
<style>${css}</style></head>
<body class="exporting"><div id="root"></div>
<script type="application/json" id="cockpit-data">${payload}</script>
<script>
(function(){
  var data = JSON.parse(document.getElementById('cockpit-data').textContent);
  var out = [];
  /* 必须先赋值再渲染：renderBlock 在下方循环里就会用到 */
  var FIELD_LABEL = { own:'执行人', src:'来源', dsc:'说明', need:'需求',
    blk:'卡点', imp:'影响', evi:'依据', std:'完成标准', nod:'节点' };
  function esc(s){ return String(s == null ? '' : s).replace(/[&<>]/g, function(c){
    return {'&':'&amp;','<':'&lt;','>':'&gt;'}[c]; }); }
  (data.tiers||[]).forEach(function(tier){
    out.push('<div class="layer"><div class="layer-h"><span class="lv">'+esc(tier.level)+'</span>'+
      '<span class="who">'+esc(tier.title)+'</span></div><div class="layer-b">');
    (tier.blocks||[]).forEach(function(b){ out.push(renderBlock(b)); });
    out.push('</div></div>');
  });
  function renderBlock(b){
    if (b.type === 'kpi'){
      var items = (b.items || []).map(function(it){
        var found = (data._kpis || []).filter(function(k){ return k.id === it.id; })[0];
        return { label: it.label, tone: it.tone, value: found ? found.value : (it.value || 0) };
      });
      var kh = '<div class="kpis">';
      items.forEach(function(it){
        kh += '<div class="kpi '+(it.tone||'b')+'"><div class="n">'+esc(it.value)+
              '</div><div class="l">'+esc(it.label)+'</div></div>';
      });
      return kh + '</div>';
    }
    if (b.type === 'table'){
      var h = '<table><thead><tr>';
      (b.columns||[]).forEach(function(c){ h += '<th>'+esc(c.label)+'</th>'; });
      h += '</tr></thead><tbody>';
      (b.rows||[]).forEach(function(r){
        h += '<tr>';
        (b.columns||[]).forEach(function(c){ h += '<td>'+esc(r.cells && r.cells[c.id] || '')+'</td>'; });
        h += '</tr>';
      });
      return h + '</tbody></table>';
    }
    if (b.type === 'kanban'){
      var h = '<div class="kb">';
      (b.columns||[]).forEach(function(col){
        h += '<div class="col"><div class="col-h"><div class="nm">'+esc(col.title)+'</div></div>';
        (b.cards||[]).filter(function(c){ return c.columnId === col.id; }).forEach(function(c){
          h += '<div class="card open"><div class="ct">'+esc(c.title)+'</div>';
          (c.fields ? Object.keys(c.fields) : []).forEach(function(f){
            if (!c.fields[f]) return;
            h += '<div class="row"><div class="k">'+esc(FIELD_LABEL[f] || f)+'</div>'+
                 '<div class="v">'+esc(c.fields[f])+'</div></div>';
          });
          h += '</div>';
        });
        h += '</div>';
      });
      return h + '</div>';
    }
    if (b.type === 'onething'){
      return '<div class="onething"><div class="t">'+esc(b.title)+'</div><div class="d">'+esc(b.body)+'</div>'+
             (b.why ? '<div class="why">'+esc(b.why)+'</div>' : '')+'</div>';
    }
    if (b.type === 'status'){
      return '<div class="status"><span class="badge '+esc(b.tone)+'">'+esc(b.label)+'</span>'+
             (b.escalateIf ? '<span class="thr">转为红灯的条件：'+esc(b.escalateIf)+'</span>' : '')+'</div>';
    }
    if (b.type === 'calendar'){
      return '<div class="sub-h"><div class="bar"></div><h3>'+esc(b.title || '当月日历')+'</h3></div>'+
             '<div class="cal-legend"><b>绿=工作日</b>　<b>蓝=休息日</b>　<b>橙=节假日</b></div>';
    }
    if (b.type === 'milestones'){
      return '<div class="sub-h"><div class="bar"></div><h3>'+esc(b.title || '关键节点')+'</h3>'+
             '<span class="hint">每月一个节点 · 到期回顾</span></div>';
    }
    if (b.type === 'text'){
      return '<div class="rt">'+esc(b.text)+'</div>';
    }
    return '';
  }
  document.getElementById('root').innerHTML = out.join('');
})();
</script></body></html>`;
    return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8' } });
  }
}

function esc(s){
  return String(s == null ? '' : s).replace(/[&<>]/g, c => ({ '&':'&amp;','<':'&lt;','>':'&gt;' }[c]));
}
