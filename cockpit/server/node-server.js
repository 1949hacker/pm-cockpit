/* ============================================================
 * Node 运行时入口（Docker / 自托管）
 * 用 Node 内置 http + node:sqlite，无需任何 npm 依赖。
 * ============================================================ */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Api } from './lib/api.js';
import { SqliteStore } from './lib/db.js';
import { runBackup } from './lib/backup.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = process.env.WEB_DIR || path.join(__dirname, '..', 'web-next-dist');
const DATA_DIR = process.env.DATA_DIR || path.join(process.cwd(), 'data');
const PORT = Number(process.env.PORT || 8788);
const HOST = process.env.HOST || '0.0.0.0';

fs.mkdirSync(DATA_DIR, { recursive: true });
const dbPath = path.join(DATA_DIR, 'cockpit.db');
const sqlite = new DatabaseSync(dbPath);
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

/* 种子文档：优先读 seed/seed.json（可用 SEED_DOC 覆盖） */
let seedDoc = process.env.SEED_DOC || '';
if (!seedDoc){
  const seedPath = process.env.SEED_FILE || path.join(__dirname, '..', 'seed', 'seed.json');
  try { seedDoc = fs.readFileSync(seedPath, 'utf8'); } catch (_) { seedDoc = ''; }
}

const env = {
  STORE: new SqliteStore(sqlite),
  SEED_DOC: seedDoc,
  GET_SEED: async () => seedDoc,
  GET_CSS: async () => {
    try { return fs.readFileSync(path.join(WEB_DIR, 'css', 'cockpit.css'), 'utf8'); }
    catch (_) { return ''; }
  },
  INIT_ADMIN_USER: process.env.INIT_ADMIN_USER || 'admin',
  INIT_ADMIN_PASSWORD: process.env.INIT_ADMIN_PASSWORD || 'admin',
  INIT_VIEW_PASSWORD: process.env.INIT_VIEW_PASSWORD || '123456',
  GITHUB_TOKEN: process.env.GITHUB_TOKEN || '',
  GITHUB_REPO: process.env.GITHUB_REPO || '',
  GITHUB_BRANCH: process.env.GITHUB_BRANCH || 'main',
  GITHUB_BACKUP_BRANCH: process.env.GITHUB_BACKUP_BRANCH || 'backups',
  INLINE_CSS: process.env.INLINE_CSS || '',
  FORCE_SECURE_COOKIE: process.env.FORCE_SECURE_COOKIE || '0'
};
const api = new Api(env);

const MIME = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8',
  '.svg':'image/svg+xml', '.png':'image/png', '.ico':'image/x-icon',
  '.woff2':'font/woff2', '.map':'application/json'
};
function serveStatic(req, res){
  let urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (urlPath === '/') urlPath = '/index.html';
  const filePath = path.join(WEB_DIR, path.normalize(urlPath).replace(/^(\.\.[\/])+/, ''));
  if (!filePath.startsWith(WEB_DIR)){ res.writeHead(403); res.end('Forbidden'); return; }
  fs.readFile(filePath, (err, buf) => {
    if (err){
      /* SPA 回退 */
      fs.readFile(path.join(WEB_DIR, 'index.html'), (e2, idx) => {
        if (e2){ res.writeHead(404); res.end('Not Found'); return; }
        res.writeHead(200, { 'content-type': MIME['.html'] });
        res.end(idx);
      });
      return;
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  /* 非 /api/ 走静态资源 */
  if (!url.pathname.startsWith('/api/')){
    serveStatic(req, res);
    return;
  }

  const chunks = [];
  for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  const headers = {};
  for (const [k, v] of Object.entries(req.headers)) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(', ') : v;
  const request = new Request(url.origin + url.pathname + url.search, {
    method: req.method, headers, body: (req.method === 'GET' || req.method === 'HEAD') ? undefined : body
  });
  const response = await api.handle(request);
  res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
  const ab = await response.arrayBuffer();
  res.end(Buffer.from(ab));
});

server.listen(PORT, HOST, () => {
  console.log('[cockpit] listening on http://' + HOST + ':' + PORT + '  data=' + DATA_DIR);
});

/* 每日自动备份（本地实现版：推 GitHub） */
if (process.env.GITHUB_TOKEN && process.env.GITHUB_REPO){
  setInterval(() => { runBackup(env).catch(e => console.error('[backup]', e)); }, 24 * 3600 * 1000);
  setTimeout(() => { runBackup(env).catch(() => {}); }, 10000);
}
