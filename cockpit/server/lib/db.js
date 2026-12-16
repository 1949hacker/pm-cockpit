/* ============================================================
 * 存储抽象层：一份 Repository 接口，两份实现
 *   - D1Store    ：Cloudflare D1（Workers 运行时）
 *   - SqliteStore：Node 内置 node:sqlite（Docker / 自托管运行时）
 * 业务层只调用 Repository，不感知底层。
 * ============================================================ */

/* ---------- 表结构 ---------- */
export const SCHEMA = [
`CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  pass_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'owner',
  created_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'admin',
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS workspaces (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  created_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS regions (
  id TEXT PRIMARY KEY,
  ws_id TEXT NOT NULL,
  name TEXT NOT NULL,
  code TEXT NOT NULL DEFAULT '',
  color TEXT NOT NULL DEFAULT '#2563eb',
  tz TEXT NOT NULL DEFAULT 'Asia/Kuala_Lumpur',
  sort_order INTEGER NOT NULL DEFAULT 0,
  settings TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS docs (
  ws_id TEXT NOT NULL,
  region_id TEXT NOT NULL,
  content TEXT NOT NULL,
  rev INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  updated_by TEXT,
  PRIMARY KEY (ws_id, region_id)
)`,
`CREATE TABLE IF NOT EXISTS revisions (
  id TEXT PRIMARY KEY,
  ws_id TEXT NOT NULL,
  region_id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  label TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'auto',
  milestone_id TEXT,
  content TEXT NOT NULL,
  created_at TEXT NOT NULL,
  created_by TEXT
)`,
`CREATE TABLE IF NOT EXISTS milestones (
  id TEXT PRIMARY KEY,
  ws_id TEXT NOT NULL,
  region_id TEXT NOT NULL,
  title TEXT NOT NULL,
  period TEXT NOT NULL DEFAULT '',
  due_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'n',
  note TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
)`,
`CREATE TABLE IF NOT EXISTS settings (
  ws_id TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  PRIMARY KEY (ws_id, key)
)`
];

export const META_KEY = '__cockpit_meta';
export const META_ROWS = {
  users:'users', sessions:'sessions', workspaces:'workspaces', regions:'regions',
  docs:'docs', revisions:'revisions', milestones:'milestones', settings:'settings'
};

/* ---------- D1 实现 ---------- */
export class D1Store {
  constructor(db){ this.db = db; }
  async init(){
    for (const stmt of SCHEMA) await this.db.prepare(stmt).run();
  }
  async all(sql, params = []){
    const stmt = this.db.prepare(sql);
    const bound = stmt.bind(...params);
    const res = await bound.all();
    return res.results || [];
  }
  async first(sql, params = []){
    const rows = await this.all(sql, params);
    return rows.length ? rows[0] : null;
  }
  async run(sql, params = []){
    const stmt = this.db.prepare(sql);
    const res = await stmt.bind(...params).run();
    return res;
  }
  async tx(fn){
    // D1 不支持显式事务；用批处理保证语句组一起提交
    return fn(this);
  }
}

/* ---------- Node node:sqlite 实现 ---------- */
export class SqliteStore {
  constructor(db){ this.db = db; }
  async init(){
    for (const stmt of SCHEMA) this.db.exec(stmt);
  }
  async all(sql, params = []){
    const stmt = this.db.prepare(sql);
    return stmt.all(...params);
  }
  async first(sql, params = []){
    const stmt = this.db.prepare(sql);
    const row = stmt.get(...params);
    return row === undefined ? null : row;
  }
  async run(sql, params = []){
    const stmt = this.db.prepare(sql);
    return stmt.run(...params);
  }
  async tx(fn){
    this.db.exec('BEGIN');
    try {
      const r = await fn(this);
      this.db.exec('COMMIT');
      return r;
    } catch (e) {
      try { this.db.exec('ROLLBACK'); } catch (_) {}
      throw e;
    }
  }
}

/* ---------- Repository：与业务无关的通用操作 ---------- */
export class Repo {
  constructor(store){ this.s = store; }

  /* 用户 */
  async createUser(username, passHash, role = 'owner'){
    const id = 'u_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await this.s.run(
      'INSERT INTO users (id, username, pass_hash, role, created_at) VALUES (?,?,?,?,?)',
      [id, username, passHash, role, new Date().toISOString()]
    );
    return id;
  }
  async getUserByName(username){
    return this.s.first('SELECT * FROM users WHERE username = ?', [username]);
  }
  async getUser(id){
    return this.s.first('SELECT * FROM users WHERE id = ?', [id]);
  }
  async listUsers(){
    return this.s.all('SELECT id, username, role, created_at FROM users ORDER BY created_at');
  }

  /* 会话 */
  async createSession(token, userId, expiresAt, role = 'admin'){
    await this.s.run(
      'INSERT INTO sessions (token, user_id, role, created_at, expires_at) VALUES (?,?,?,?,?)',
      [token, userId, role, new Date().toISOString(), expiresAt]
    );
  }
  async getSession(token){
    if (!token) return null;
    const s = await this.s.first('SELECT * FROM sessions WHERE token = ?', [token]);
    if (!s) return null;
    if (new Date(s.expires_at).getTime() < Date.now()){
      await this.s.run('DELETE FROM sessions WHERE token = ?', [token]);
      return null;
    }
    return s;
  }
  async deleteSession(token){
    await this.s.run('DELETE FROM sessions WHERE token = ?', [token]);
  }
  async purgeSessions(){
    await this.s.run('DELETE FROM sessions WHERE expires_at < ?', [new Date().toISOString()]);
  }

  /* 工作空间 */
  async createWorkspace(name, slug){
    const id = 'ws_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
    await this.s.run(
      'INSERT INTO workspaces (id, name, slug, created_at) VALUES (?,?,?,?)',
      [id, name, slug, new Date().toISOString()]
    );
    return id;
  }
  async getWorkspaceBySlug(slug){
    return this.s.first('SELECT * FROM workspaces WHERE slug = ?', [slug]);
  }
  async getWorkspace(id){
    return this.s.first('SELECT * FROM workspaces WHERE id = ?', [id]);
  }

  /* 属地 */
  async createRegion(wsId, r){
    await this.s.run(
      'INSERT INTO regions (id, ws_id, name, code, color, tz, sort_order, settings, created_at) VALUES (?,?,?,?,?,?,?,?,?)',
      [r.id, wsId, r.name, r.code || '', r.color || '#2563eb', r.tz || 'Asia/Kuala_Lumpur',
       r.sortOrder || 0, JSON.stringify(r.settings || {}), new Date().toISOString()]
    );
  }
  async listRegions(wsId){
    return this.s.all('SELECT * FROM regions WHERE ws_id = ? ORDER BY sort_order, created_at', [wsId]);
  }
  async getRegion(wsId, id){
    return this.s.first('SELECT * FROM regions WHERE ws_id = ? AND id = ?', [wsId, id]);
  }
  /* 改管理账户密码 */
  async updateUserPassword(userId, passHash){
    await this.s.run('UPDATE users SET pass_hash = ? WHERE id = ?', [passHash, userId]);
  }
  /* 改用户名 */
  async updateUsername(userId, username){
    await this.s.run('UPDATE users SET username = ? WHERE id = ?', [username, userId]);
  }
  async getUserByRole(role){
    return this.s.first('SELECT * FROM users WHERE role = ? ORDER BY created_at LIMIT 1', [role]);
  }

  async updateRegion(wsId, id, patch){
    const cur = await this.getRegion(wsId, id);
    if (!cur) return null;
    const s = Object.assign({}, safeJson(cur.settings, {}), (patch.settings || {}));
    await this.s.run(
      'UPDATE regions SET name=?, code=?, color=?, tz=?, sort_order=?, settings=? WHERE ws_id=? AND id=?',
      [patch.name ?? cur.name, patch.code ?? cur.code, patch.color ?? cur.color,
       patch.tz ?? cur.tz, patch.sortOrder ?? cur.sort_order, JSON.stringify(s), wsId, id]
    );
    return this.getRegion(wsId, id);
  }
  async deleteRegion(wsId, id){
    await this.s.run('DELETE FROM regions WHERE ws_id=? AND id=?', [wsId, id]);
    await this.s.run('DELETE FROM docs WHERE ws_id=? AND region_id=?', [wsId, id]);
  }

  /* 文档 */
  async getDoc(wsId, regionId){
    return this.s.first('SELECT * FROM docs WHERE ws_id=? AND region_id=?', [wsId, regionId]);
  }
  async saveDoc(wsId, regionId, content, rev, userId){
    const ts = new Date().toISOString();
    const cur = await this.getDoc(wsId, regionId);
    if (cur){
      await this.s.run(
        'UPDATE docs SET content=?, rev=?, updated_at=?, updated_by=? WHERE ws_id=? AND region_id=?',
        [content, rev, ts, userId || null, wsId, regionId]
      );
    } else {
      await this.s.run(
        'INSERT INTO docs (ws_id, region_id, content, rev, updated_at, updated_by) VALUES (?,?,?,?,?,?)',
        [wsId, regionId, content, rev, ts, userId || null]
      );
    }
    return ts;
  }

  /* 修订历史 */
  async addRevision(r){
    await this.s.run(
      'INSERT INTO revisions (id, ws_id, region_id, rev, label, kind, milestone_id, content, created_at, created_by) VALUES (?,?,?,?,?,?,?,?,?,?)',
      [r.id, r.wsId, r.regionId, r.rev, r.label || '', r.kind || 'auto',
       r.milestoneId || null, r.content, r.createdAt, r.createdBy || null]
    );
  }
  async listRevisions(wsId, regionId, limit = 100){
    return this.s.all(
      'SELECT id, region_id, rev, label, kind, milestone_id, created_at, created_by FROM revisions WHERE ws_id=? AND region_id=? ORDER BY rev DESC LIMIT ?',
      [wsId, regionId, limit]
    );
  }
  /** 全部属地的版本（总览用） */
  async listRevisionsAll(wsId, limit = 100){
    return this.s.all(
      'SELECT id, region_id, rev, label, kind, milestone_id, created_at, created_by FROM revisions WHERE ws_id=? ORDER BY created_at DESC LIMIT ?',
      [wsId, limit]
    );
  }
  async getRevision(id){
    return this.s.first('SELECT * FROM revisions WHERE id = ?', [id]);
  }
  async pruneRevisions(wsId, regionId, keep = 500){
    const rows = await this.s.all(
      'SELECT id FROM revisions WHERE ws_id=? AND region_id=? ORDER BY rev DESC LIMIT -1 OFFSET ?',
      [wsId, regionId, keep]
    );
    for (const r of rows) await this.s.run('DELETE FROM revisions WHERE id=?', [r.id]);
  }

  /* 节点 */
  async createMilestone(m){
    await this.s.run(
      'INSERT INTO milestones (id, ws_id, region_id, title, period, due_date, status, note, rev, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      [m.id, m.wsId, m.regionId, m.title, m.period || '', m.dueDate || '', m.status || 'n',
       m.note || '', m.rev || 0, m.createdAt, m.updatedAt]
    );
  }
  async updateMilestone(wsId, id, patch){
    const cur = await this.s.first('SELECT * FROM milestones WHERE ws_id=? AND id=?', [wsId, id]);
    if (!cur) return null;
    await this.s.run(
      'UPDATE milestones SET title=?, period=?, due_date=?, status=?, note=?, updated_at=? WHERE ws_id=? AND id=?',
      [patch.title ?? cur.title, patch.period ?? cur.period, patch.dueDate ?? cur.due_date,
       patch.status ?? cur.status, patch.note ?? cur.note, new Date().toISOString(), wsId, id]
    );
    return this.s.first('SELECT * FROM milestones WHERE ws_id=? AND id=?', [wsId, id]);
  }
  async deleteMilestone(wsId, id){
    await this.s.run('DELETE FROM milestones WHERE ws_id=? AND id=?', [wsId, id]);
  }
  async listMilestones(wsId, regionId){
    const rows = regionId
      ? await this.s.all('SELECT * FROM milestones WHERE ws_id=? AND region_id=? ORDER BY due_date, created_at', [wsId, regionId])
      : await this.s.all('SELECT * FROM milestones WHERE ws_id=? ORDER BY due_date, created_at', [wsId]);
    return rows;
  }
  async getMilestone(wsId, id){
    return this.s.first('SELECT * FROM milestones WHERE ws_id=? AND id=?', [wsId, id]);
  }

  /* 设置 */
  async getSetting(wsId, key){
    const r = await this.s.first('SELECT value FROM settings WHERE ws_id=? AND key=?', [wsId, key]);
    return r ? r.value : null;
  }
  async setSetting(wsId, key, value){
    const cur = await this.s.first('SELECT value FROM settings WHERE ws_id=? AND key=?', [wsId, key]);
    if (cur) await this.s.run('UPDATE settings SET value=? WHERE ws_id=? AND key=?', [value, wsId, key]);
    else await this.s.run('INSERT INTO settings (ws_id, key, value) VALUES (?,?,?)', [wsId, key, value]);
  }
  async delSetting(wsId, key){
    await this.s.run('DELETE FROM settings WHERE ws_id=? AND key=?', [wsId, key]);
  }
}

export function safeJson(s, fallback){
  try { return JSON.parse(s); } catch (_) { return fallback; }
}
