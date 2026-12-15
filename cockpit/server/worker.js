/* ============================================================
 * Cloudflare Workers 入口
 *   - /api/*  → API 层
 *   - 其余    → 静态资源（Workers Static Assets）
 * ============================================================ */
import { Api } from './lib/api.js';
import { D1Store } from './lib/db.js';
import { runBackup } from './lib/backup.js';

let apiPromise = null;
function getApi(env){
  if (!apiPromise){
    const store = new D1Store(env.DB);
    apiPromise = new Api({
      ...env,
      STORE: store,
      /* 从静态资源绑定读取样式表，供导出单文件时内联 */
      GET_CSS: async () => {
        if (!env.ASSETS) return '';
        try {
          const res = await env.ASSETS.fetch(new Request('https://assets.local/css/cockpit.css'));
          return res.ok ? await res.text() : '';
        } catch (_) { return ''; }
      },
      /* 初始内容：静态资源里的 seed.json */
      GET_SEED: async () => {
        if (env.SEED_DOC) return env.SEED_DOC;
        if (!env.ASSETS) return '';
        try {
          const res = await env.ASSETS.fetch(new Request('https://assets.local/seed.json'));
          return res.ok ? await res.text() : '';
        } catch (_) { return ''; }
      }
    });
  }
  return apiPromise;
}

/* 构造带 STORE 绑定的 env（fetch 与 cron 共用） */
function buildEnv(env){
  return {
    ...env,
    STORE: new D1Store(env.DB),
    GET_CSS: async () => {
      if (!env.ASSETS) return '';
      try {
        const res = await env.ASSETS.fetch(new Request('https://assets.local/css/cockpit.css'));
        return res.ok ? await res.text() : '';
      } catch (_) { return ''; }
    },
    GET_SEED: async () => {
      if (env.SEED_DOC) return env.SEED_DOC;
      if (!env.ASSETS) return '';
      try {
        const res = await env.ASSETS.fetch(new Request('https://assets.local/seed.json'));
        return res.ok ? await res.text() : '';
      } catch (_) { return ''; }
    }
  };
}

export default {
  async fetch(req, env, ctx){
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')){
      const api = getApi(env);
      try {
        return await api.handle(req);
      } catch (e){
        return new Response(JSON.stringify({ error: String(e && e.message || e) }), {
          status: 500, headers: { 'content-type': 'application/json' }
        });
      }
    }
    if (env.ASSETS && env.ASSETS.fetch){
      return env.ASSETS.fetch(req);
    }
    return new Response('Not Found', { status: 404 });
  },

  /* 定时任务：每日自动备份到 GitHub
     注意：必须传带 STORE 绑定的 env，否则备份读不到数据库 */
  async scheduled(controller, env, ctx){
    ctx.waitUntil(
      runBackup(buildEnv(env)).catch(e => console.error('[backup] failed:', e && e.message || e))
    );
  }
};
