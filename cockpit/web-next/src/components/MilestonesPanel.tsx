import * as React from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { Badge, Button, Input } from '../lib/ui';
import { EX_STATUS } from '../lib/fields';
import type { Milestone } from '../lib/types';

/* ============================================================
   关键节点 —— 每月一个可验收的关口
   ============================================================ */

export function MilestonesPanel({ editable }: { editable: boolean }) {
  const { regionId } = useApp();
  const [list, setList] = React.useState<Milestone[]>([]);
  const [adding, setAdding] = React.useState(false);
  const [title, setTitle] = React.useState('');
  const [due, setDue] = React.useState('');
  const [err, setErr] = React.useState('');

  const now = new Date();
  const period = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

  const load = React.useCallback(() => {
    api.milestones(regionId).then((r) => setList(r.milestones)).catch(() => setList([]));
  }, [regionId]);

  React.useEffect(() => {
    load();
  }, [load]);

  const create = async () => {
    if (!title.trim()) return;
    try {
      await api.createMilestone({
        regionId,
        title: title.trim(),
        period,
        dueDate: due,
        status: 'n',
        note: '',
      });
      setTitle('');
      setDue('');
      setAdding(false);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const setStatus = async (m: Milestone, status: string) => {
    try {
      await api.updateMilestone(m.id, { status } as any);
      load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const remove = async (m: Milestone) => {
    if (!window.confirm('删除节点「' + m.title + '」？')) return;
    await api.deleteMilestone(m.id);
    load();
  };

  const upcoming = list.filter((m) => m.period === period);
  const others = list.filter((m) => m.period !== period);

  const row = (m: Milestone, other?: boolean) => (
    <div
      key={m.id}
      className='group flex items-center gap-2.5 border-b border-[var(--color-line-soft)] py-2 last:border-0'
    >
      <span className='min-w-0 flex-1 truncate text-[12.5px] text-[var(--color-ink)]'>
        {m.title}
        {other ? (
          <span className='num ml-2 text-[11px] text-[var(--color-ink-4)]'>{m.period}</span>
        ) : null}
      </span>
      {m.due_date ? (
        <span className='num shrink-0 text-[11.5px] text-[var(--color-ink-4)]'>{m.due_date}</span>
      ) : null}
      {editable ? (
        <select
          value={m.status}
          onChange={(e) => setStatus(m, e.target.value)}
          className='h-6 shrink-0 rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 text-[11.5px]'
        >
          {EX_STATUS.map(([v, l]) => (
            <option key={v} value={v}>
              {l}
            </option>
          ))}
        </select>
      ) : (
        <Badge tone={m.status === 'g' ? 'g' : m.status === 'a' ? 'a' : 'neutral'}>
          {EX_STATUS.find((x) => x[0] === m.status)?.[1] || '待启动'}
        </Badge>
      )}
      {editable ? (
        <button
          type='button'
          onClick={() => remove(m)}
          title='删除节点'
          className='shrink-0 text-[11px] text-[var(--color-ink-4)] opacity-0 transition-opacity hover:text-[var(--color-r)] group-hover:opacity-100'
        >
          ✕
        </button>
      ) : null}
    </div>
  );

  return (
    <div>
      {err ? (
        <div className='mb-2 rounded-md bg-[var(--color-r-soft)] px-3 py-1.5 text-[12px] text-[var(--color-r-ink)]'>
          {err}
        </div>
      ) : null}

      {upcoming.length === 0 && others.length === 0 ? (
        <div className='text-[12px] text-[var(--color-ink-4)]'>
          本月还没有节点 —— 每月定一个可验收的关口，复盘时才有抓手。
        </div>
      ) : null}

      {upcoming.map((m) => row(m))}
      {others.length ? (
        <>
          <div className='pb-1 pt-2 text-[11px] text-[var(--color-ink-4)]'>其他月份</div>
          {others.map((m) => row(m, true))}
        </>
      ) : null}

      {editable ? (
        adding ? (
          <div className='mt-2 flex items-center gap-2'>
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='节点名称'
              autoFocus
              className='h-7 flex-1'
            />
            <Input
              value={due}
              onChange={(e) => setDue(e.target.value)}
              placeholder='2026-03-15'
              className='num h-7 w-[110px]'
            />
            <Button variant='primary' size='sm' onClick={create}>
              保存
            </Button>
            <Button variant='ghost' size='sm' onClick={() => setAdding(false)}>
              取消
            </Button>
          </div>
        ) : (
          <button
            type='button'
            onClick={() => setAdding(true)}
            className='mt-2 w-full rounded-md border border-dashed border-[var(--color-line-strong)] py-1.5 text-[12px] text-[var(--color-ink-4)] transition-colors hover:border-[var(--color-brand-line)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-ink)]'
          >
            ＋ 加一个本月节点
          </button>
        )
      ) : null}
    </div>
  );
}