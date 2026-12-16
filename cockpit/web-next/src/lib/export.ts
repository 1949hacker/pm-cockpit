import type { Doc } from './types';

/* ============================================================
   导出
   · PNG   —— 整页超清长图，2 倍清晰度
   · SVG   —— 真正的矢量图，放大不糊，PPT/打印都行
   · HTML  —— 单文件（样式内联），离线也能打开
   · JSON  —— 纯数据备份
   ============================================================ */

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function stamp() {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    p(d.getMonth() + 1) +
    p(d.getDate()) +
    '-' +
    p(d.getHours()) +
    p(d.getMinutes())
  );
}

/** 收集所有样式表文本（同源才读得到；生产构建的 CSS 也是同源） */
function collectCss(): string {
  const parts: string[] = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList | null = null;
    try {
      rules = (sheet as CSSStyleSheet).cssRules;
    } catch (_) {
      continue;
    }
    if (!rules) continue;
    for (const rule of Array.from(rules)) parts.push(rule.cssText);
  }
  return parts.join('\n');
}

/**
 * 克隆导出内容。
 * 优先用 .export-capture（整页：L0+L1+L2 全在一张长图里），
 * 没有则退回当前视图。
 */
function cloneForExport(opts?: { watermark?: boolean }): HTMLElement {
  const source =
    document.querySelector('.export-capture') || document.getElementById('root');
  const clone = (source || document.body).cloneNode(true) as HTMLElement;
  /* 离屏容器的定位样式在克隆里要还原，否则 foreignObject 量不到真实尺寸。
     用 relative 而不是 static：水印层是 absolute inset-0，
     需要一个定位祖先才能铺满整页内容高度。 */
  clone.style.position = 'relative';
  clone.style.left = 'auto';
  clone.style.top = 'auto';
  clone.style.width = '1500px';
  clone.style.opacity = '1';
  clone.style.pointerEvents = 'auto';
  /* 导出副本要去掉 inert / aria-hidden —— 导出的文件要能选中、打印、交互 */
  clone.removeAttribute('inert');
  clone.removeAttribute('aria-hidden');
  clone.querySelectorAll('[inert]').forEach((el) => el.removeAttribute('inert'));
  /* 不保留水印时，去掉水印层 */
  if (opts && opts.watermark === false){
    clone.querySelectorAll('[data-export-watermark]').forEach((el) => el.remove());
  }
  clone.querySelectorAll('[data-export-ignore]').forEach((el) => el.remove());
  /* 编辑态下状态列是 <select>，直接删会连内容一起丢。
     先把选中项的文字写成静态文本，再删控件。 */
  clone.querySelectorAll('select').forEach((sel) => {
    const opt = sel.options[sel.selectedIndex];
    const span = document.createElement('span');
    span.textContent = opt ? opt.textContent : '';
    span.style.cssText = 'font-size:11.5px;color:var(--color-ink-2);';
    sel.replaceWith(span);
  });
  clone.querySelectorAll('button, input, textarea').forEach((el) => {
    /* 保留只读文本，删掉一切表单控件 */
    el.remove();
  });
  clone.querySelectorAll('[contenteditable]').forEach((el) => {
    el.removeAttribute('contenteditable');
  });
  return clone;
}

/** 导出为独立 HTML 文件（样式内联） */
export function exportHtml(title: string, opts?: { watermark?: boolean }) {
  const clone = cloneForExport(opts);
  const css = collectCss();
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title.replace(/</g, '&lt;')}</title>
<style>${css}</style></head>
<body class="bg-[var(--color-canvas)]">
${clone.outerHTML}
</body></html>`;
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), `${title}_${stamp()}.html`);
}

/** 导出为 JSON（纯数据，可备份 / 迁移） */
export function exportJson(doc: Doc, name: string) {
  const text = JSON.stringify(doc, null, 2);
  download(new Blob([text], { type: 'application/json;charset=utf-8' }), `${name}_${stamp()}.json`);
}

/** 把导出内容包成 SVG（矢量，foreignObject 承载 HTML） */
function buildSvg(clone: HTMLElement): { svg: string; W: number; H: number } {
  const css = collectCss();
  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  clone.insertBefore(styleEl, clone.firstChild);

  /* 量尺寸：先挂到离屏容器上，foreignObject 需要真实布局 */
  const holder = document.createElement('div');
  holder.style.cssText =
    'position:fixed;left:-99999px;top:0;width:' +
    Math.max(900, document.documentElement.scrollWidth) +
    'px;';
  holder.appendChild(clone);
  document.body.appendChild(holder);
  const W = Math.ceil(holder.scrollWidth);
  const H = Math.ceil(holder.scrollHeight);
  const markup = new XMLSerializer().serializeToString(clone);
  document.body.removeChild(holder);

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + W + '" height="' + H + '" ' +
    'viewBox="0 0 ' + W + ' ' + H + '">' +
    '<foreignObject x="0" y="0" width="100%" height="100%">' +
    markup +
    '</foreignObject></svg>';
  return { svg, W, H };
}

/** 导出为 SVG 矢量图（放大不糊） */
export function exportSvg(title: string, opts?: { watermark?: boolean }) {
  const clone = cloneForExport(opts);
  const { svg } = buildSvg(clone);
  download(
    new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
    `${title}_${stamp()}.svg`
  );
}

/** 导出超清 PNG 长图（2 倍清晰度） */
export async function exportPng(title: string, opts?: { watermark?: boolean }): Promise<void> {
  const clone = cloneForExport(opts);
  const { svg, W, H } = buildSvg(clone);
  const scale = Math.min(2, 12000 / Math.max(W, H));
  const cw = Math.round(W * scale);
  const ch = Math.round(H * scale);

  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  const img = new Image();

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('渲染失败'));
    img.src = url;
  });

  const cv = document.createElement('canvas');
  cv.width = cw;
  cv.height = ch;
  const ctx = cv.getContext('2d');
  if (!ctx) throw new Error('画布不可用');
  ctx.fillStyle = '#f7f8fa';
  ctx.fillRect(0, 0, cw, ch);
  ctx.drawImage(img, 0, 0, cw, ch);

  const blob = await new Promise<Blob | null>((resolve) => cv.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('导出失败');
  download(blob, `${title}_${stamp()}.png`);
}

/** 打印（浏览器可另存为 PDF） */
export function printPage() {
  window.print();
}