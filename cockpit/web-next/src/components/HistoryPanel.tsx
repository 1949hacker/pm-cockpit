import * as React from 'react';
import { api } from '../lib/api';
import { useApp } from '../lib/store';
import { Badge, Button, Dialog, Empty } from '../lib/ui';
import type { Revision } from '../lib/types';

/* ============================================================
   版本历史 —— 每次保存都留档，可回看、可回滚
   ============================================================ */

export function HistoryPanel({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { regionId, actions } = useApp();
  const [revs, setRevs] = React.useState<Revision[] | null>(null);
  const [busy, setBusy] = React.useState('');
  const [err, setErr] = React.useState('');

  const load = React.useCallback(() => {
    api.revisions(regionId).then((r) => setRevs(r.revisions)).catch((e) => setErr(e.message));
  }, [regionId]);

  React.useEffect(() => {
    if (open) {
      setRevs(null);
      setErr('');
      load();
    }
  }, [open, load]);

  const restore = async (r: Revision) => {
    if (!window.confirm('回滚到该版本？当前内容会先被自动留档，可再回滚回来。')) return;
    setBusy(r.id);
    try {
      await api.restoreRevision(r.id);
      await actions.reload();
      load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy('');
    }
  };

  const KIND: Record<string, string> = {
    auto: '自动留档',
    manual: '手动留档',
    restore: '回滚产生',
    milestone: '里程碑'
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title='版本历史'
      description='每次保存都会留一份快照，点「回滚」即可回到那时的内容'
      width={620}
      footer={
        <Button variant='ghost' size='md' onClick={onClose}>
          关闭
        </Button>
      }
    >
      {err ? (
        <div className='mb-3 rounded-md bg-[var(--color-r-soft)] px-3 py-2 text-[12px] text-[var(--color-r-ink)]'>
          {err}
        </div>
      ) : null}

      {revs === null ? (
        <div className='py-8 text-center text-[12.5px] text-[var(--color-ink-4)]'>载入中…</div>
      ) : revs.length === 0 ? (
        <Empty title='还没有版本记录' hint='保存一次内容后就会出现历史版本' />
      ) : (
        <div className='-mx-1'>
          {revs.map((r) => (
            <div
              key={r.id}
              className='flex items-center gap-3 border-b border-[var(--color-line-soft)] px-1 py-2.5 last:border-0'
            >
              <div className='num w-12 shrink-0 text-[12px] text-[var(--color-ink-4)]'>r{r.rev}</div>
              <div className='min-w-0 flex-1'>
                <div className='text-[12.5px] text-[var(--color-ink)]'>
                  {r.label || KIND[r.kind] || r.kind}
                </div>
                <div className='num mt-0.5 text-[11px] text-[var(--color-ink-4)]'>
                  {String(r.created_at).replace('T', ' ').slice(0, 16)}
                </div>
              </div>
              <Badge tone={r.kind === 'restore' ? 'y' : 'neutral'}>{KIND[r.kind] || r.kind}</Badge>
              <Button variant='subtle' size='sm' disabled={busy === r.id} onClick={() => restore(r)}>
                {busy === r.id ? '回滚中' : '回滚'}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Dialog>
  );
}