import * as React from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { Badge, Button, Dialog, Empty } from '../lib/ui';
import { EX_STATUS, ST_STATUS, nodeLabel } from '../lib/fields';
import type { DiffRow, Milestone } from '../lib/types';

/* ============================================================
   月度回顾 —— 这个月变了什么、还剩什么
   ============================================================ */

export function ReviewPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { regionId } = useApp();
  const now = new Date();
  const [period, setPeriod] = React.useState(
    now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0')
  );
  const [data, setData] = React.useState<any>(null);
  const [err, setErr] = React.useState('');

  const load = React.useCallback(
    (p: string) => {
      setData(null);
      setErr('');
      api.review(regionId, p).then(setData).catch((e) => setErr(e.message));
    },
    [regionId]
  );

  React.useEffect(() => {
    if (open) load(period);
  }, [open, period, load]);

  const shift = (delta: number) => {
    const parts = period.split('-').map(Number);
    const d = new Date(parts[0], parts[1] - 1 + delta, 1);
    setPeriod(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'));
  };

  const NODE_ORDER = ['g', 'b', 'y', 'a', 'n', 'r', 'p', 'o'];
  const byNode: Record<string, number> = (data && data.stats && data.stats.byNode) || {};
  const diff = (data && data.diff) || { added: [], removed: [], changed: [] };

  const diffLine = (d: DiffRow) => (
    <li key={d.id + (d.field || '')} className='flex gap-2 py-1'>
      <span className='shrink-0 text-[11px] text-[var(--color-ink-4)]'>
        {d.kind === 'card' ? '卡片' : '清单'}
      </span>
      <span className='min-w-0 flex-1 truncate text-[12px] text-[var(--color-ink-2)]'>
        {d.name || '未命名'}
        {d.fieldLabel ? <span className='text-[var(--color-ink-4)]'> · {d.fieldLabel}</span> : null}
      </span>
      <span className='shrink-0 text-[11.5px] text-[var(--color-ink-4)]'>
        <span className='line-through'>{d.from || '空'}</span>
        <span className='mx-1'>→</span>
        <span className='text-[var(--color-ink)]'>{d.to || '空'}</span>
      </span>
    </li>
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title='月度回顾'
      description='这个月新增了什么、改了什么、还剩多少未收口'
      width={680}
      footer={
        <Button variant='ghost' size='md' onClick={onClose}>
          关闭
        </Button>
      }
    >
      <div className='mb-4 flex items-center gap-2'>
        <Button variant='subtle' size='sm' onClick={() => shift(-1)}>
          ‹ 上月
        </Button>
        <input
          type='month'
          value={period}
          onChange={(e) => setPeriod(e.target.value)}
          className='num h-7 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-[12.5px]'
        />
        <Button variant='subtle' size='sm' onClick={() => shift(1)}>
          下月 ›
        </Button>
      </div>

      {err ? (
        <div className='mb-3 rounded-md bg-[var(--color-r-soft)] px-3 py-2 text-[12px] text-[var(--color-r-ink)]'>
          {err}
        </div>
      ) : null}

      {data === null && !err ? (
        <div className='py-10 text-center text-[12.5px] text-[var(--color-ink-4)]'>载入中…</div>
      ) : data ? (
        <div className='space-y-4'>
          <div>
            <div className='mb-2 text-[12px] font-semibold text-[var(--color-ink)]'>当前状态分布</div>
            <div className='flex flex-wrap gap-1.5'>
              {NODE_ORDER.filter((n) => byNode[n]).map((n) => (
                <span
                  key={n}
                  className='badge'
                  style={{ background: 'var(--color-line-soft)', color: 'var(--color-ink-2)' }}
                >
                  {nodeLabel(n)} <span className='num'>{byNode[n]}</span>
                </span>
              ))}
              {!NODE_ORDER.some((n) => byNode[n]) ? (
                <span className='text-[12px] text-[var(--color-ink-4)]'>暂无卡片</span>
              ) : null}
            </div>
          </div>

          <div>
            <div className='mb-1.5 text-[12px] font-semibold text-[var(--color-ink)]'>本月变更</div>
            {diff.changed.length === 0 && diff.added.length === 0 && diff.removed.length === 0 ? (
              <div className='text-[12px] text-[var(--color-ink-4)]'>这个月还没有变更记录</div>
            ) : (
              <ul className='divide-y divide-[var(--color-line-soft)] rounded-lg border border-[var(--color-line)] px-3'>
                {diff.added.map((d: DiffRow) => (
                  <li key={'a' + d.id} className='flex gap-2 py-1.5'>
                    <Badge tone='g'>新增</Badge>
                    <span className='min-w-0 flex-1 truncate text-[12px] text-[var(--color-ink-2)]'>
                      {d.name || '未命名'}
                    </span>
                  </li>
                ))}
                {diff.removed.map((d: DiffRow) => (
                  <li key={'r' + d.id} className='flex gap-2 py-1.5'>
                    <Badge tone='r'>移除</Badge>
                    <span className='min-w-0 flex-1 truncate text-[12px] text-[var(--color-ink-3)] line-through'>
                      {d.name || '未命名'}
                    </span>
                  </li>
                ))}
                {diff.changed.map(diffLine)}
              </ul>
            )}
          </div>

          <div>
            <div className='mb-1.5 text-[12px] font-semibold text-[var(--color-ink)]'>本月节点</div>
            {(!data.milestones || data.milestones.length === 0) ? (
              <div className='text-[12px] text-[var(--color-ink-4)]'>本月没有登记节点</div>
            ) : (
              <div className='space-y-1.5'>
                {data.milestones.map((m: Milestone) => (
                  <div
                    key={m.id}
                    className='flex items-center gap-2 rounded-lg border border-[var(--color-line)] px-3 py-2'
                  >
                    <span className='text-[12.5px] text-[var(--color-ink)]'>{m.title}</span>
                    {m.due_date ? (
                      <span className='num text-[11.5px] text-[var(--color-ink-4)]'>{m.due_date}</span>
                    ) : null}
                    <span className='ml-auto text-[11.5px] text-[var(--color-ink-3)]'>
                      {EX_STATUS.find((x) => x[0] === m.status)?.[1] ||
                        ST_STATUS.find((x) => x[0] === m.status)?.[1] ||
                        m.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}
    </Dialog>
  );
}