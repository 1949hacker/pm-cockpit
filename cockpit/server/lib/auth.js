/* ============================================================
 * 认证：双通道
 *   - 管理账户（admin）：可编辑、可管理、可改密码
 *   - 查看密码（viewer）：只读访问，用于给领导/协同方看
 * 密码哈希用 scrypt；会话区分角色，服务端强制只读。
 * ============================================================ */
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';

const SESSION_DAYS = 30;

export function hashPassword(pw){
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(pw, salt, 64).toString('hex');
  return 'scrypt$' + salt + '$' + hash;
}
export function verifyPassword(pw, stored){
  try {
    const parts = String(stored).split('$');
    if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
    const salt = parts[1];
    const expected = Buffer.from(parts[2], 'hex');
    const actual = scryptSync(pw, salt, 64);
    if (expected.length !== actual.length) return false;
    return timingSafeEqual(expected, actual);
  } catch (_) {
    return false;
  }
}
export function newToken(){
  return randomBytes(32).toString('base64url');
}
export function tokenHash(t){
  return createHash('sha256').update(t).digest('hex');
}
export function sessionExpiry(){
  return new Date(Date.now() + SESSION_DAYS * 86400000).toISOString();
}
export function parseCookies(header){
  const out = {};
  if (!header) return out;
  String(header).split(';').forEach(part => {
    const i = part.indexOf('=');
    if (i < 0) return;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  });
  return out;
}
export function cookieHeader(name, value, opts = {}){
  let s = name + '=' + encodeURIComponent(value) + '; Path=/; HttpOnly; SameSite=Lax';
  if (opts.maxAge !== undefined) s += '; Max-Age=' + Math.floor(opts.maxAge / 1000);
  if (opts.secure) s += '; Secure';
  return s;
}

/* ---------- 登录限速 ---------- */
const attempts = new Map();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_FAIL = 8;

export function loginBlocked(ip){
  const rec = attempts.get(ip);
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) { attempts.delete(ip); return false; }
  return rec.n >= MAX_FAIL;
}
export function noteFail(ip){
  const rec = attempts.get(ip);
  if (!rec || Date.now() - rec.first > WINDOW_MS) attempts.set(ip, { n:1, first:Date.now() });
  else rec.n++;
}
export function clearFail(ip){ attempts.delete(ip); }
