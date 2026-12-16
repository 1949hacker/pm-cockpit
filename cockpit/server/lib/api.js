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
  diffDocs, docForRegion, periodOf, monthlyStats, mergeDocs, resolveKpis,
  deriveBrief, withBrief
} from '../../shared/model.js';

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
      /* 默认访问密码：123456（登录后可改，也可改成空 = 不设密码）。
         用 ?? 而非 ||：显式留空要能表达「不设密码」。 */
      const initView = this.env.INIT_VIEW_PASSWORD ?? '123456';
      await repo.setSetting(ws.id, 'view_password', initView ? hashPassword(initView) : '');
    }
    /* 迁移历史遗留：访问密码曾存在字面量 'default' 键下 */
    await this.migrateViewPassword(ws.id);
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
  /** 默认工作区 id —— 设置类数据的存储键统一用它 */
  async defaultWsId(){
    const ws = await this.repo.getWorkspaceBySlug('default');
    return ws ? ws.id : 'default';
  }

  /**
   * 一次性迁移：历史版本把访问密码存在字面量 'default' 这个 workspace 键下，
   * 而其他设置用的是真实工作区 id。两种键并存会导致：
   *   · 通用设置接口（用真实 id 读）读不到访问密码
   *   · 将来支持多工作区时，各工作区共用同一个 'default' 键会互相覆盖
   * 迁移规则：新键没有值才搬旧值；旧键一律清掉。
   * 幂等 —— 迁移后旧键不存在，重复启动不会覆盖管理员后来改过的密码。
   */
  async migrateViewPassword(wsId){
    if (wsId === 'default') return;
    const legacy = await this.repo.getSetting('default', 'view_password');
    if (legacy === null) return;           /* 旧键没有值，无需迁移 */
    const current = await this.repo.getSetting(wsId, 'view_password');
    if (current === null){
      await this.repo.setSetting(wsId, 'view_password', legacy);
    }
    await this.repo.delSetting('default', 'view_password');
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
    /* 只读会话不绑定具体用户，用一个虚拟用户对象 */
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
        const merged = mergeDocs(docs, labels);
        return json({
          region: '', rev: maxRev, updatedAt: latest,
          readOnly: true,
          doc: withBrief(merged)
        });
      }
      const doc = await this.repo.getDoc(ws.id, region);
      if (!doc) return err('文档不存在', 404);
      const parsed = JSON.parse(doc.content);
      /* 访客与管理员看到的内容一致（都是三层），区别只在能不能改。
         __brief 由服务端统一算出，保证简报内容在任何身份下都相同。 */
      return json({
        region,
        rev: doc.rev,
        updatedAt: doc.updated_at,
        doc: withBrief(parsed)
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

    /* 说明：HTML / PNG / JSON 导出由前端完成（web-next/src/lib/export.ts）。
       旧的服务端导出端点已下线 —— 它依赖随前端重写删除的旧样式表，
       产出的页面没有样式。 */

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

    if (p === '/api/share-link' && method === 'POST'){
      /* 生成分享链接：把访问密码写进链接（类百度网盘「提取码」）。
         管理员已通过管理账户认证，这里直接把当前访问密码签进 URL。
         密码在服务端加密存储，明文只在签发链接这一刻出现。 */
      let body;
      try { body = await req.json(); } catch (_) { return err('请求格式错误', 400); }
      const stored = await this.repo.getSetting(ws.id, 'view_password');
      if (!stored) return err('当前未设置访问密码，无需密码即可分享', 400);
      /* 管理账户不持有明文密码，无法还原 ——
         改为让前端提交它自己设置的密码，服务端校验后签发。 */
      const provided = String(body.password || '');
      if (!verifyPassword(provided, stored)) return err('访问密码不正确', 401);
      const origin = this.reqOrigin(req);
      const url = origin + '/?pw=' + encodeURIComponent(provided);
      return json({ ok: true, url, password: provided });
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

  /** 请求来源（用于生成分享链接） */
  reqOrigin(req){
    const proto = req.headers.get('x-forwarded-proto') ||
      (this.isHttps(req) ? 'https' : 'http');
    const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
    return host ? proto + '://' + host : '';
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
      /* 访问密码：与设置项比对，只读进入。
         若管理员把访问密码设为空（未设置），则无需密码即可只读查看。 */
      const stored = await this.repo.getSetting(await this.defaultWsId(), 'view_password');
      if (stored){
        if (!verifyPassword(pw, stored)){
          noteFail(ip);
          return err('访问密码错误', 401);
        }
      } else if (pw){
        /* 未设密码却传了密码 —— 忽略密码内容，直接放行（保持链接可用） */
      }
      clearFail(ip);
      const raw = newToken();
      await this.repo.createSession(tokenHash(raw), 'viewer', sessionExpiry(), 'viewer');
      return json({
        ok: true,
        username: '访客',
        role: mode
      }, 200, {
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
    const viewPass = await this.repo.getSetting(ws.id, 'view_password');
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
    const next = String(body.newPassword || '');
    /* 留空 = 取消访问密码，拿到链接即可只读查看 */
    if (next && next.length < 4) return err('新密码至少 4 位，或留空表示取消密码', 400);
    /* 调用方已通过管理账户认证（服务端已强制），
       因此不再要求输入「当前访问密码」——
       改了就是直接生效，旧密码立即失效。 */
    await this.repo.setSetting(await this.defaultWsId(), 'view_password', next ? hashPassword(next) : '');
    return json({ ok: true, passwordRequired: !!next });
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
    /* 只读与管理员看到的内容一致（访客看全部三层），
       所以回顾的 diff 不需要按角色裁剪。 */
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
}
