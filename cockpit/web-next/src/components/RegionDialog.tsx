import * as React from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { Badge, Button, Check, Dialog, Field, Input, Textarea } from '../lib/ui';
import type { Region } from '../lib/types';

const WD = ['日', '一', '二', '三', '四', '五', '六'];
const TZ_LIST = [
  'Asia/Kuala_Lumpur', 'Asia/Bangkok', 'Asia/Jakarta', 'Asia/Singapore',
  'Asia/Ho_Chi_Minh', 'Asia/Shanghai', 'Asia/Tokyo', 'Asia/Manila',
  'Asia/Kolkata', 'Europe/London', 'America/New_York'
];

/* ============================================================
   属地设置：名称、时区、每周工作日、节假日清单
   ============================================================ */
export function RegionDialog({
  open,
  onClose,
  region
}: {
  open: boolean;
  onClose: () => void;
  region?: Region;
}) {
  const { actions, regions } = useApp();
  const [name, setName] = React.useState('');
  const [tz, setTz] = React.useState('Asia/Kuala_Lumpur');
  const [workdays, setWorkdays] = React.useState<number[]>([1, 2, 3, 4, 5]);
  const [holText, setHolText] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState('');

  React.useEffect(() => {
    if (!open || !region) return;
    setName(region.name);
    setTz(region.tz);
    setWorkdays(region.settings?.workdays?.length ? region.settings.workdays : [1, 2, 3, 4, 5]);
    setHolText((region.settings?.holidays || []).map((h) => h.date + ' ' + (h.name || '')).join('\n'));
    setErr('');
  }, [open, region]);

  const save = async () => {
    if (!region) return;
    setBusy(true);
    setErr('');
    try {
      const holidays = holText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .map((l) => {
          const m = l.match(/^(\d{4}-\d{2}-\d{2})\s*(.*)$/);
          return m ? { date: m[1], name: m[2] || '节假日' } : null;
        })
        .filter(Boolean) as { date: string; name: string }[];
      const bad = holText
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .filter((l) => !/^\d{4}-\d{2}-\d{2}\s*(.*)$/.test(l));
      if (bad.length) {
        setErr('以下行格式不对（应为 2026-01-01 元旦）：' + bad[0]);
        setBusy(false);
        return;
      }
      await actions.updateRegion(region.id, {
        name,
        tz,
        settings: { ...region.settings, workdays, holidays }
      });
      onClose();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const addRegion = async () => {
    const n = window.prompt('新属地名称（例如：越南）');
    if (!n) return;
    try {
      const res = await api.createRegion({
        name: n,
        color: ['#2563eb', '#d97706', '#16a34a', '#7c3aed', '#0891b2'][regions.length % 5],
        tz: 'Asia/Kuala_Lumpur',
        settings: { workdays: [1, 2, 3, 4, 5], holidays: [], overrides: {} }
      });
      await actions.reload();
      onClose();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={region ? '属地设置 · ' + region.name : '属地'}
      description="工作日与节假日按属地独立配置，日历上点某天还能临时覆盖"
      width={520}
      footer={
        <>
          <Button variant="ghost" size="md" onClick={onClose}>
            取消
          </Button>
          <Button variant="primary" size="md" onClick={save} disabled={busy}>
            {busy ? '保存中…' : '保存'}
          </Button>
        </>
      }
    >
      {err ? (
        <div className="mb-3 rounded-md bg-[var(--color-r-soft)] px-3 py-2 text-[12px] text-[var(--color-r-ink)]">
          {err}
        </div>
      ) : null}

      <Field label="名称">
        <Input value={name} onChange={(e) => setName(e.target.value)} />
      </Field>

      <Field label="时区">
        <select
          value={tz}
          onChange={(e) => setTz(e.target.value)}
          className="h-8 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-[13px]"
        >
          {TZ_LIST.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </Field>

      <Field label="每周工作日" hint="未勾选的视为休息日">
        <div className="flex gap-1.5">
          {WD.map((w, i) => (
            <button
              key={i}
              type="button"
              onClick={() =>
                setWorkdays((prev) =>
                  prev.indexOf(i) >= 0 ? prev.filter((x) => x !== i) : [...prev, i].sort()
                )
              }
              className={
                'h-8 w-8 rounded-md border text-[12.5px] font-medium transition-colors ' +
                (workdays.indexOf(i) >= 0
                  ? 'border-[var(--color-brand)] bg-[var(--color-brand)] text-white'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-3)] hover:bg-[var(--color-surface-2)]')
              }
            >
              {w}
            </button>
          ))}
        </div>
      </Field>

      <Field
        label="节假日清单"
        hint="每行一条，格式：2026-01-01 元旦。补齐全年只需粘贴一次"
      >
        <Textarea
          value={holText}
          onChange={(e) => setHolText(e.target.value)}
          placeholder={'2026-01-01 元旦\n2026-02-17 春节'}
          style={{ minHeight: '120px' }}
        />
      </Field>

      <div className="mt-1 border-t border-[var(--color-line-soft)] pt-3">
        <Button variant="subtle" size="sm" onClick={addRegion}>
          ＋ 新增属地
        </Button>
      </div>
    </Dialog>
  );
}
