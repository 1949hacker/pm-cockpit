import * as React from 'react';

/* ============================================================
   水印层
   · 文字水印平铺整页
   · 可叠加访客标识与时间
   · 管理员可「对自己隐藏」
   ============================================================ */
export function WatermarkLayer({
  watermark,
  wmSession,
  role,
  variant = 'page'
}: {
  watermark: any;
  wmSession: any;
  role: string;
  /** page = 铺满视口（页面用）；export = 铺满内容高度（导出用） */
  variant?: 'page' | 'export';
}) {
  const w = watermark || {};
  if (!w.enabled) return null;
  /* 「对自己隐藏」只影响页面上的自己看；
     导出是给别人看的，仍要带水印，否则等于白做。 */
  if (variant === 'page' && w.hideForSelf && role === 'admin') return null;

  const lines: string[] = [];
  if (w.text) lines.push(w.text);
  if (w.showNickname && wmSession?.nickname) lines.push(wmSession.nickname);
  if (w.showId && wmSession?.id) lines.push(wmSession.id);
  if (w.showTime && wmSession?.time) lines.push(wmSession.time);
  if (!lines.length) return null;

  const fs = w.fontSize || 15;
  const lh = fs * 1.85;
  const longest = lines.reduce((m, l) => Math.max(m, l.length), 1);
  const cellW = Math.max(200, longest * fs * 0.62 + 80);
  const cellH = lh * lines.length + 40;
  const rot = w.rotate === undefined ? -22 : w.rotate;
  const opacity = Math.max(0.05, Math.min(1, w.opacity || 0.3));
  const color = w.color || '#8a94a6';
  const pid = 'wmp' + Math.floor(Math.random() * 1e9);

  const texts = lines
    .map(
      (t, i) =>
        '<text x="' + cellW / 2 + '" y="' + (26 + i * lh) + '" text-anchor="middle" ' +
        'font-family="-apple-system,PingFang SC,Microsoft YaHei,sans-serif" ' +
        'font-size="' + fs + '" font-weight="600" fill="' + color + '">' +
        String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
        '</text>'
    )
    .join('');

  return (
    <div
      aria-hidden
      data-export-watermark={variant === 'export' ? '1' : undefined}
      className={
        variant === 'export'
          ? 'pointer-events-none absolute inset-0 z-[9998]'
          : 'pointer-events-none fixed inset-0 z-[9998]'
      }
      style={{ opacity }}
      dangerouslySetInnerHTML={{
        __html:
          '<svg xmlns="http://www.w3.org/2000/svg" style="position:absolute;inset:0;width:100%;height:100%">' +
          '<defs><pattern id="' + pid + '" width="' + cellW + '" height="' + cellH + '" ' +
          'patternUnits="userSpaceOnUse" patternTransform="rotate(' + rot + ')">' +
          texts +
          '</pattern></defs>' +
          '<rect width="100%" height="100%" fill="url(#' + pid + ')"/></svg>'
      }}
    />
  );
}
