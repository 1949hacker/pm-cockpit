import type { Doc } from './types';

/* ============================================================
   导出
   · JSON  ：数据备份，可再导入
   · HTML  ：当前视图快照（样式内联，脱离系统也能打开）
   · PNG   ：高清长图，可直接贴进汇报材料
   · 打印  ：浏览器打印，另存为 PDF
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

/** 克隆当前页面，清掉不该进导出的交互元素 */
function cloneForExport(): HTMLElement {
  const root = document.getElementById('root');
  const clone = (root || document.body).cloneNode(true) as HTMLElement;
  clone.querySelectorAll('[data-export-ignore]').forEach((el) => el.remove());
  clone.querySelectorAll('button, select, input, textarea').forEach((el) => {
    /* 保留只读文本，删掉一切表单控件 */
    el.remove();
  });
  clone.querySelectorAll('[contenteditable]').forEach((el) => {
    el.removeAttribute('contenteditable');
  });
  return clone;
}

/** 导出为独立 HTML 文件（样式内联） */
export function exportHtml(title: string) {
  const clone = cloneForExport();
  const css = collectCss();
  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>${title.replace(/</g, '&lt;')}</title>
<style>${css}</style>
</head><body class="bg-[var(--color-canvas)]">
${clone.outerHTML}
</body></html>`;
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), `${title}_${stamp()}.html`);
}

/** 导出为 JSON（纯数据，可备份 / 迁移） */
export function exportJson(doc: Doc, name: string) {
  const text = JSON.stringify(doc, null, 2);
  download(new Blob([text], { type: 'application/json;charset=utf-8' }), `${name}_${stamp()}.json`);
}

/** 导出高清 PNG（整页长图） */
export async function exportPng(title: string): Promise<void> {
  const clone = cloneForExport();
  const css = collectCss();

  /* 量出内容尺寸 */
  const holder = document.createElement('div');
  holder.style.cssText =
    'position:fixed;left:-99999px;top:0;width:' +
    Math.max(900, document.documentElement.scrollWidth) + 'px;';
  holder.appendChild(clone);
  document.body.appendChild(holder);

  const W = Math.ceil(holder.scrollWidth);
  const H = Math.ceil(holder.scrollHeight);
  const scale = Math.min(2, 12000 / Math.max(W, H));
  const cw = Math.round(W * scale);
  const ch = Math.round(H * scale);

  const styleEl = document.createElement('style');
  styleEl.textContent = css;
  clone.insertBefore(styleEl, clone.firstChild);

  const markup = new XMLSerializer().serializeToString(clone);
  document.body.removeChild(holder);

  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="' + cw + '" height="' + ch + '" ' +
    'viewBox="0 0 ' + W + ' ' + H + '">' +
    '<foreignObject x="0" y="0" width="100%" height="100%">' +
    markup +
    '</foreignObject></svg>';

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
