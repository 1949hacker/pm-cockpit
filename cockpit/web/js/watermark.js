/* ============================================================
 * 水印系统（参考 WPS 文档水印）
 *   - 文字水印：自定义文案，平铺整页
 *   - 访客水印：访客昵称 / 访问者标识 / 文档操作时间
 *   - 效果：透明度可调，默认 30%
 *   - 「对自己隐藏水印」：管理员本人可关闭，水印仍随内容保存
 * 水印随文档数据一起持久化，导出时一并带上。
 * ============================================================ */

/** 水印默认值 */
export const WM_DEFAULTS = {
  enabled: true,
  text: '内部数据，严禁外流',
  showNickname: true,
  showId: true,
  showTime: true,
  opacity: 0.3,
  hideForSelf: false,
  fontSize: 15,
  rotate: -22,
  color: '#8a94a6'
};

/** 生成水印渲染参数 */
export function wmContext(wm, session){
  const w = Object.assign({}, WM_DEFAULTS, wm || {});
  const nickname = (session && session.nickname) || '访客';
  const sid = (session && session.id) || '—';
  const time = (session && session.time) || new Date().toISOString();
  const parts = [];
  if (w.text) parts.push(w.text);
  if (w.showNickname) parts.push(nickname);
  if (w.showId) parts.push(sid);
  if (w.showTime) parts.push(time);
  return {
    enabled: !!w.enabled,
    lines: parts,
    opacity: Math.max(0.05, Math.min(1, Number(w.opacity) || 0.3)),
    fontSize: w.fontSize || 15,
    rotate: w.rotate === undefined ? -22 : w.rotate,
    color: w.color || '#8a94a6',
    hideForSelf: !!w.hideForSelf
  };
}

/* 每次渲染用唯一 pattern id，避免页面水印与预览水印互相覆盖 */
let wmSeq = 0;

/**
 * 渲染水印 SVG（平铺）
 * @param {object} ctx  wmContext 的结果
 * @param {object} opt  { mode:'page'|'preview' }
 */
export function renderWatermark(ctx, opt){
  opt = opt || {};
  if (!ctx.enabled || !ctx.lines.length) return null;
  const preview = opt.mode === 'preview';
  const fs = preview ? Math.max(12, ctx.fontSize - 1) : ctx.fontSize;
  const lh = fs * 1.85;
  const longest = ctx.lines.reduce((m, l) => Math.max(m, String(l).length), 1);
  const cellW = Math.max(200, longest * fs * 0.62 + 80);
  const cellH = lh * ctx.lines.length + 40;
  const id = 'wmPat' + (++wmSeq);
  const rot = ctx.rotate;

  const lines = ctx.lines.map((t, i) =>
    '<text x="' + (cellW / 2) + '" y="' + (26 + i * lh) + '" text-anchor="middle" ' +
    'font-family="-apple-system,BlinkMacSystemFont,PingFang SC,Microsoft YaHei,sans-serif" ' +
    'font-size="' + fs + '" font-weight="600" fill="' + ctx.color + '">' +
    escapeXml(t) + '</text>'
  ).join('');

  /* 页面模式：整页固定层；预览模式：填满预览容器 */
  const style = preview
    ? 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;opacity:' + ctx.opacity
    : 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9998;opacity:' + ctx.opacity;

  return '<svg class="wm-layer' + (preview ? ' wm-svg' : '') + '" xmlns="http://www.w3.org/2000/svg" style="' + style + '">' +
    '<defs><pattern id="' + id + '" width="' + cellW + '" height="' + cellH + '" ' +
    'patternUnits="userSpaceOnUse" patternTransform="rotate(' + rot + ')">' +
    lines + '</pattern></defs>' +
    '<rect width="100%" height="100%" fill="url(#' + id + ')"/></svg>';
}

function escapeXml(s){
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/** 会话标识（用于水印中的访问者信息） */
export function makeWatermarkSession(username, role){
  const now = new Date();
  const pad = v => (v < 10 ? '0' : '') + v;
  return {
    nickname: username || '访客',
    id: (username || 'v') + '-' + Math.random().toString(36).slice(2, 8).toUpperCase(),
    time: now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate()) +
          ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes()) + ':' + pad(now.getSeconds()),
    role: role || 'admin'
  };
}
