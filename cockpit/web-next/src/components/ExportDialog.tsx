import * as React from 'react';
import { useApp } from '../lib/store';
import { Button, Check, Dialog } from '../lib/ui';
import { exportHtml, exportJson, exportPng, exportSvg, printPage } from '../lib/export';

/* ============================================================
   导出 —— 一份内容，五种去处
   · PNG   整页超清长图，贴汇报材料
   · SVG   真矢量，放大不糊
   · HTML  离线打开、转发给他人
   · JSON  数据备份
   · 打印  另存为 PDF
   ============================================================ */

export function ExportDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { doc, regions, regionId } = useApp();
  const [busy, setBusy] = React.useState('');
  const [msg, setMsg] = React.useState('');
  const [keepWatermark, setKeepWatermark] = React.useState(true);

  React.useEffect(() => {
    if (open) setMsg('');
  }, [open]);

  const title = (doc && doc.workspace && doc.workspace.title) || 'PM Cockpit';
  const regionName =
    (regions.find((r) => r.id === regionId) || {}).name || '全部属地';

  const run = async (kind: string) => {
    setBusy(kind);
    setMsg('');
    try {
      if (kind === 'png') {
        await exportPng(title, { watermark: keepWatermark });
        setMsg('高清长图已导出（PNG · 2 倍）');
      } else if (kind === 'svg') {
        exportSvg(title, { watermark: keepWatermark });
        setMsg('矢量图已导出（SVG · 放大不糊）');
      } else if (kind === 'html') {
        exportHtml(title, { watermark: keepWatermark });
        setMsg('单文件 HTML 已导出');
      } else if (kind === 'json') {
        exportJson(doc!, title);
        setMsg('JSON 已导出');
      } else if (kind === 'print') {
        printPage();
      }
    } catch (e: any) {
      setMsg('导出失败：' + (e && e.message ? e.message : e));
    } finally {
      setBusy('');
    }
  };

  const Item = (
    props: { k: string; label: string; desc: string; primary?: boolean }
  ) => (
    <button
      type='button'
      onClick={() => run(props.k)}
      disabled={!!busy}
      className={
        'flex w-full items-start gap-3 rounded-lg border px-3.5 py-3 text-left transition-colors disabled:opacity-50 ' +
        (props.primary
          ? 'border-[var(--color-brand-line)] bg-[var(--color-brand-soft)] hover:bg-[#e5eafb]'
          : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:bg-[var(--color-surface-2)]')
      }
    >
      <div className='min-w-0 flex-1'>
        <div className={
          'text-[13px] font-semibold ' +
          (props.primary ? 'text-[var(--color-brand-ink)]' : 'text-[var(--color-ink)]')
        }>
          {props.label}
        </div>
        <div className='mt-0.5 text-[11.5px] leading-relaxed text-[var(--color-ink-4)]'>
          {props.desc}
        </div>
      </div>
      <span className='shrink-0 text-[11.5px] text-[var(--color-ink-4)]'>
        {busy === props.k ? '处理中…' : ''}
      </span>
    </button>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title='导出'
      description={'范围：' + regionName + ' · 当前视图'}
      width={520}
      footer={
        <Button variant='ghost' size='md' onClick={onClose}>
          关闭
        </Button>
      }
    >
      <div className='mb-3 flex items-center gap-2 rounded-md bg-[var(--color-surface-2)] px-3 py-2'>
        <Check
          checked={keepWatermark}
          onChange={setKeepWatermark}
          label='保留水印（便于追溯来源）'
        />
      </div>

      <div className='space-y-2'>
        <Item k='png' primary label='导出高清长图（PNG）' desc='整页长图，2 倍清晰度，可直接贴进汇报材料' />
        <Item k='svg' label='导出矢量图（SVG）' desc='真正的矢量图，放大不糊，PPT 与打印都适用' />
        <Item k='html' label='导出单文件 HTML' desc='样式内联，离线也能打开，转给他人照样看到排版' />
        <Item k='json' label='导出 JSON' desc='纯数据备份，可用于迁移或自查' />
        <Item k='print' label='打印 / 另存为 PDF' desc='走浏览器打印，排版按纸张宽度自适应' />
      </div>

      {msg ? (
        <div className='mt-3 rounded-md bg-[var(--color-g-soft)] px-3 py-2 text-[12px] text-[var(--color-g-ink)]'>
          {msg}
        </div>
      ) : null}
    </Dialog>
  );
}