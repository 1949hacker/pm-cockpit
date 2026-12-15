import * as React from 'react';
import { Dialog } from '../lib/ui';
import { useApp } from '../lib/store';

/* ============================================================
   命令面板（Cmd/Ctrl+K）
   一个人用的系统，不能靠鼠标找按钮 —— 键盘直达是核心效率手段。
   ============================================================ */
export interface CmdItem {
  id: string;
  label: string;
  hint?: string;
  group: string;
  run: () => void;
}

export function CommandPalette({
  open,
  onClose,
  items
}: {
  open: boolean;
  onClose: () => void;
  items: CmdItem[];
}) {
  const [q, setQ] = React.useState('');
  const [idx, setIdx] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (open) {
      setQ('');
      setIdx(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const filtered = React.useMemo(() => {
    const kw = q.trim().toLowerCase();
    if (!kw) return items;
    return items.filter(
      (i) =>
        i.label.toLowerCase().includes(kw) ||
        (i.hint || '').toLowerCase().includes(kw) ||
        i.group.toLowerCase().includes(kw)
    );
  }, [q, items]);

  React.useEffect(() => {
    setIdx(0);
  }, [q]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setIdx((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const it = filtered[idx];
      if (it) {
        onClose();
        it.run();
      }
    }
  };

  let lastGroup = '';

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title=""
      width={560}
    >
      <div className="-mx-5 -mt-4 -mb-4">
        <div className="flex items-center gap-2 border-b border-[var(--color-line)] px-5 py-3">
          <svg width="15" height="15" viewBox="0 0 16 16" fill="none" className="shrink-0 text-[var(--color-ink-4)]">
            <circle cx="7" cy="7" r="4.5" stroke="currentColor" strokeWidth="1.4" />
            <path d="M10.5 10.5 14 14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKey}
            placeholder="搜索板块、卡片、切换视图…"
            className="w-full bg-transparent text-[13.5px] outline-none placeholder:text-[var(--color-ink-4)]"
          />
          <kbd className="rounded border border-[var(--color-line)] bg-[var(--color-surface-2)] px-1.5 py-0.5 text-[10.5px] text-[var(--color-ink-4)]">
            Esc
          </kbd>
        </div>
        <div className="max-h-[380px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-8 text-center text-[12.5px] text-[var(--color-ink-4)]">
              没有匹配项
            </div>
          ) : (
            filtered.map((it, i) => {
              const showGroup = it.group !== lastGroup;
              lastGroup = it.group;
              return (
                <React.Fragment key={it.id}>
                  {showGroup && (
                    <div className="px-2.5 pb-1 pt-2 text-[10.5px] font-semibold uppercase tracking-wide text-[var(--color-ink-4)]">
                      {it.group}
                    </div>
                  )}
                  <div
                    className="cmdk-item"
                    data-active={i === idx}
                    onMouseEnter={() => setIdx(i)}
                    onClick={() => {
                      onClose();
                      it.run();
                    }}
                  >
                    <div className="min-w-0 flex-1 truncate">{it.label}</div>
                    {it.hint ? (
                      <div className="shrink-0 truncate text-[11.5px] text-[var(--color-ink-4)]">
                        {it.hint}
                      </div>
                    ) : null}
                  </div>
                </React.Fragment>
              );
            })
          )}
        </div>
      </div>
    </Dialog>
  );
}
