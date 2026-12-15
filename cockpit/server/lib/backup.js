/* ============================================================
 * 自动备份：把每日快照推到 GitHub 私有仓（人可读、可 diff）
 * 无 GITHUB_TOKEN 时静默跳过，不影响主流程。
 * ============================================================ */
import { Repo } from './db.js';
import { nowISO, periodOf } from '../../web/js/shared.js';

const API = 'https://api.github.com';

/* 备份走独立分支（默认 backups），避免与代码提交互相冲突 */
function backupBranch(env){
  return env.GITHUB_BACKUP_BRANCH || 'backups';
}

async function ghRequest(env, method, path, body){
  const token = env.GITHUB_TOKEN;
  const branch = backupBranch(env);
  const url = API + '/repos/' + env.GITHUB_REPO + '/contents/' + path;
  const headers = {
    'authorization': 'Bearer ' + token,
    'accept': 'application/vnd.github+json',
    'user-agent': 'pm-cockpit-backup',
    'x-github-api-version': '2022-11-28'
  };
  let res;
  if (method === 'PUT'){
    headers['content-type'] = 'application/json';
    res = await fetch(url, { method:'PUT', headers, body: JSON.stringify(body) });
  } else {
    const q = url + '?ref=' + encodeURIComponent(branch);
    res = await fetch(q, { method:'GET', headers });
  }
  return res;
}

/** 确保备份分支存在（不存在则从默认分支创建） */
async function ensureBackupBranch(env){
  const branch = backupBranch(env);
  const base = env.GITHUB_BRANCH || 'main';
  const ref = API + '/repos/' + env.GITHUB_REPO + '/git/ref/heads/' + branch;
  const headers = {
    'authorization': 'Bearer ' + env.GITHUB_TOKEN,
    'accept': 'application/vnd.github+json',
    'user-agent': 'pm-cockpit-backup',
    'content-type': 'application/json'
  };
  let res = await fetch(ref, { method:'GET', headers });
  if (res.ok) return true;
  /* 分支不存在：从 base 创建（创建用 /git/refs，查询用 /git/ref/heads/） */
  const baseRef = await fetch(API + '/repos/' + env.GITHUB_REPO + '/git/ref/heads/' + base, {
    method:'GET', headers
  });
  if (!baseRef.ok) return false;
  const j = await baseRef.json();
  const create = await fetch(API + '/repos/' + env.GITHUB_REPO + '/git/refs', {
    method:'POST', headers,
    body: JSON.stringify({ ref: 'refs/heads/' + branch, sha: j.object.sha })
  });
  return create.ok;
}

async function fileExists(env, path){
  const res = await ghRequest(env, 'GET', path);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('GitHub GET ' + path + ' -> ' + res.status);
  const j = await res.json();
  return { sha: j.sha, content: j.content ? Buffer.from(j.content, 'base64').toString('utf8') : '' };
}

async function putFile(env, path, content, message){
  const exist = await fileExists(env, path);
  const body = {
    message: message,
    content: Buffer.from(content, 'utf8').toString('base64'),
    branch: backupBranch(env)
  };
  if (exist) body.sha = exist.sha;
  const res = await ghRequest(env, 'PUT', path, body);
  if (!res.ok){
    const t = await res.text();
    throw new Error('GitHub PUT ' + path + ' -> ' + res.status + ' ' + t.slice(0, 200));
  }
  return res.json();
}

/**
 * 执行一次备份：导出各属地文档 + 节点清单，写入仓库 data/ 目录
 * 每天一个文件，月末追加里程碑汇总。
 */
export async function runBackup(env){
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO){
    return { skipped: true, reason: '未配置 GITHUB_TOKEN / GITHUB_REPO' };
  }
  const repo = new Repo(env.STORE);
  const ws = await repo.getWorkspaceBySlug('default');
  if (!ws) return { skipped: true, reason: '无工作空间' };

  /* 确保备份分支存在 */
  const branchOk = await ensureBackupBranch(env);
  if (!branchOk) return { skipped: true, reason: '无法创建备份分支' };

  const regions = await repo.listRegions(ws.id);
  const stamp = nowISO();
  const day = stamp.slice(0, 10);
  const written = [];

  for (const r of regions){
    const doc = await repo.getDoc(ws.id, r.id);
    if (!doc) continue;
    let parsed = {};
    try { parsed = JSON.parse(doc.content); } catch (_) {}
    const out = {
      region: r.id,
      regionName: r.name,
      rev: doc.rev,
      updatedAt: doc.updated_at,
      exportedAt: stamp,
      doc: parsed
    };
    const path = 'data/' + r.id + '/' + day + '.json';
    await putFile(env, path, JSON.stringify(out, null, 2),
      'backup: ' + r.name + ' ' + day + ' (rev ' + doc.rev + ')');
    written.push(path);
  }

  /* 节点汇总（月度可读） */
  const ms = await repo.listMilestones(ws.id, '');
  const lines = ['# 关键节点汇总', '', '更新时间：' + stamp, ''];
  const byPeriod = new Map();
  for (const m of ms){
    const k = m.period || periodOf();
    if (!byPeriod.has(k)) byPeriod.set(k, []);
    byPeriod.get(k).push(m);
  }
  for (const [period, list] of [...byPeriod.entries()].sort().reverse()){
    lines.push('## ' + period);
    for (const m of list){
      lines.push('- ' + (m.title || '未命名') + '　状态:' + (m.status || 'n') +
                 (m.due_date ? '　到期:' + m.due_date : '') + (m.note ? '　' + m.note : ''));
    }
    lines.push('');
  }
  await putFile(env, 'data/MILESTONES.md', lines.join('\n'), 'backup: 节点汇总 ' + day);
  written.push('data/MILESTONES.md');

  return { ok: true, written, branch: backupBranch(env), at: stamp };
}
