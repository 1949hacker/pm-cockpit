import * as React from 'react';
import { cn } from '../lib/utils';
import { useApp } from '../lib/store';
import type { Region } from '../lib/types';

/* ============================================================
   当月日历
   · 工作日 / 休息日 / 节假日 三态，可点选循环
   · 规则来自属地设置（每周工作日 + 节假日清单）
   · 编辑态才可点击
   ============================================================ */
const WD = ['日', '一', '二', '三', '四', '五', '六'];

function defaultType(d: Date, r: Region): 'w' | 'r' | 'h' {
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hol = (r.settings.holidays || []).some((h) => h.date === key);
  if (hol) return 'h';
  const wd = r.settings.workdays && r.settings.workdays.length ? r.settings.workdays : [1, 2, 3, 4, 5];
  return wd.includes(d.getDay()) ? 'w' : 'r';
}

function typeOf(d: Date, r: Region): 'w' | 'r' | 'h' {
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ov = (r.settings.overrides || {})[key];
  return (ov as any) || defaultType(d, r);
}

const NEXT: Record<string, 'w' | 'r' | 'h'> = { w: 'r', r: 'h', h: 'w' };

export function Calendar({ region, compact }: { region: Region; compact?: boolean }) {
  const { actions, editing, role } = useApp();
  const [ym, setYm] = React.useState(() => {
    const n = new Date();
    return { y: n.getFullYear(), m: n.getMonth() };
  });

  const canEdit = editing && role === 'admin';

  const first = new Date(ym.y, ym.m, 1).getDay();
  const dim = new Date(ym.y, ym.m + 1, 0).getDate();
  const today = new Date();
  const isToday = (d: Date) =>
    d.getFullYear() === today.getFullYear() &&
    d.getMonth() === today.getMonth() &&
    d.getDate() === today.getDate();

  const cycle = (d: Date) => {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const cur = typeOf(d, region);
    const next = NEXT[cur];
    const ov = { ...(region.settings.overrides || {}) };
    if (next === defaultType(d, region)) delete ov[key];
    else ov[key] = next;
    actions.updateRegion(region.id, { settings: { ...region.settings, overrides: ov } });
  };

  const shift = (delta: number) => {
    setYm((v) => {
      const d = new Date(v.y, v.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const cells: React.ReactNode[] = [];
  for (let i = 0; i < first; i++) cells.push(<div key={'b' + i} />);
  for (let d = 1; d <= dim; d++) {
    const date = new Date(ym.y, ym.m, d);
    const t = typeOf(date, region);
    cells.push(
      <button
        key={d}
        type="button"
        disabled={!canEdit}
        onClick={() => canEdit && cycle(date)}
        title={canEdit ? '点击切换：工作日 → 休息日 → 节假日' : undefined}
        className={cn(
          'flex flex-col items-center justify-center rounded-md border transition-colors',
          compact ? 'h-6 text-[10.5px]' : 'h-8 text-[11.5px]',
          t === 'w' && 'border-[#cdebd9] bg-[var(--color-g-soft)] text-[var(--color-g-ink)]',
          t === 'r' && 'border-[#d5e2fb] bg-[var(--color-b-soft)] text-[var(--color-b-ink)]',
          t === 'h' && 'border-[#f2e0b8] bg-[var(--color-y-soft)] text-[var(--color-y-ink)]',
          !canEdit && 'cursor-default',
          isToday(date) && 'ring-2 ring-[var(--color-brand)] ring-offset-1'
        )}
      >
        <span className="num font-medium">{d}</span>
        {!compact && (
          <span className="mt-0.5 text-[9px] leading-none opacity-70">
            {t === 'w' ? '工作' : t === 'r' ? '休息' : '节假日'}
          </span>
        )}
      </button>
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => shift(-1)}
          className="h-6 w-6 rounded text-[13px] text-[var(--color-ink-3)] hover:bg-[var(--color-line-soft)]"
          aria-label="上个月"
        >
          ‹
        </button>
        <div className="num text-[12.5px] font-semibold text-[var(--color-ink)]">
          {ym.y} 年 {ym.m + 1} 月
        </div>
        <button
          type="button"
          onClick={() => shift(1)}
          className="h-6 w-6 rounded text-[13px] text-[var(--color-ink-3)] hover:bg-[var(--color-line-soft)]"
          aria-label="下个月"
        >
          ›
        </button>
        <span className="ml-auto text-[11px] text-[var(--color-ink-4)]">
          {canEdit ? '点击日期可切换类型' : ''}
        </span>
      </div>
      <div className="grid grid-cols-7 gap-1">
        {WD.map((w) => (
          <div
            key={w}
            className="pb-0.5 text-center text-[10.5px] font-medium text-[var(--color-ink-4)]"
          >
            {w}
          </div>
        ))}
        {cells}
      </div>

      {/* 图例：颜色含义必须写明，否则看的人只能猜 */}
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--color-line-soft)] pt-2 text-[10.5px] text-[var(--color-ink-4)]">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-[#cdebd9] bg-[var(--color-g-soft)]" />
          绿色 = 工作日
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-[#d5e2fb] bg-[var(--color-b-soft)]" />
          蓝色 = 休息日
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-[3px] border border-[#f2e0b8] bg-[var(--color-y-soft)]" />
          橙色 = 节假日
        </span>
      </div>
    </div>
  );
}
