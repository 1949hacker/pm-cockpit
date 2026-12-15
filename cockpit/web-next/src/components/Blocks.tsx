import * as React from 'react';
import { Badge, Button, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { Editable } from './Editable';
import { Kanban } from './Kanban';
import { cn } from '../lib/utils';
import type { Block, Card as CardModel, Region } from '../lib/types';

/* ============================================================
   板块渲染 —— 保持与文档模型一一对应
   ============================================================ */

const NODE_LABEL: Record<string, string> = {
  g: '已完成', b: '进行中', y: '等回复', a: '受阻',
  n: '待启动', r: '待批', p: '待决策', o: '条件触发'
};
const NODE_TONE: Record<string, any> = {
  g: 'g', b: 'b', y: 'y', a: 'a', n: 'n', r: 'r', p: 'p', o: 'o'
};

export function BlockView({
  block,
  editable,
  onChange,
  region,
  kpiMap
}: {
  block: Block;
  editable: boolean;
  onChange: (b: Block) => void;
  region?: Region;
  kpiMap?: Record<string, number>;
}) {
  switch (block.type) {
    case 'status':
      return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Badge
            tone={block.tone === 'r' ? 'r' : block.tone === 'g' ? 'g' : 'y'}
            className="px-2.5 py-1 text-[13px]"
          >
            {block.label}
          </Badge>
          {block.escalateIf ? (
            <div className="text-[12px] text-[var(--color-ink-3)]">
              转为红灯的条件：
              <span className="text-[var(--color-ink-2)]">{block.escalateIf}</span>
            </div>
          ) : null}
        </div>
      );

    case 'kpi':
      return (
        <div className="grid grid-cols-4 gap-2.5">
          {block.items.map((it) => (
            <div
              key={it.id}
              className="relative overflow-hidden rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-3"
            >
              <span
                className={cn(
                  'absolute inset-y-0 left-0 w-[3px]',
                  it.tone === 'g' ? 'bg-[var(--color-g)]' :
                  it.tone === 'r' ? 'bg-[var(--color-r)]' :
                  it.tone === 'y' ? 'bg-[var(--color-y)]' : 'bg-[var(--color-b)]'
                )}
              />
              <div
                className={cn(
                  'num text-[26px] font-semibold leading-none tracking-tight',
                  it.tone === 'g' ? 'text-[var(--color-g-ink)]' :
                  it.tone === 'r' ? 'text-[var(--color-r-ink)]' :
                  it.tone === 'y' ? 'text-[var(--color-y-ink)]' : 'text-[var(--color-b-ink)]'
                )}
              >
                {(kpiMap && kpiMap[it.id] !== undefined ? kpiMap[it.id] : it.value) ?? 0}
              </div>
              <div className="mt-1.5 text-[12px] font-medium text-[var(--color-ink-2)]">
                {it.label}
              </div>
            </div>
          ))}
        </div>
      );

    case 'onething':
      return (
        <div className="rounded-lg border-l-[3px] border-l-[var(--color-y)] border-y border-r border-[var(--color-line)] bg-[var(--color-y-soft)] px-4 py-3.5">
          <div className="text-[11.5px] font-semibold tracking-wide text-[var(--color-y-ink)]">
            {block.title}
          </div>
          <div className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--color-ink)]">
            {block.body}
          </div>
          {block.why ? (
            <div className="mt-2 text-[12px] leading-relaxed text-[var(--color-ink-2)]">
              {block.why}
            </div>
          ) : null}
        </div>
      );

    case 'table':
      return <TableBlock block={block} editable={editable} onChange={onChange} />;

    case 'kanban':
      return (
        <Kanban
          block={block}
          editable={editable}
          onChange={onChange}
          renderCard={(card) => (
            <div className="px-2.5 pb-2.5 pt-2">
              {card.fields?.blk ? (
                <div className="mb-1.5 line-clamp-2 text-[11.5px] leading-relaxed text-[var(--color-ink-3)]">
                  {card.fields.blk}
                </div>
              ) : null}
              <div className="flex items-center gap-1.5">
                {card.fields?.own ? (
                  <Badge tone="neutral">{card.fields.own}</Badge>
                ) : null}
                {card.node?.d ? (
                  <span className="num text-[10.5px] text-[var(--color-ink-4)]">
                    {card.node.d}
                  </span>
                ) : null}
              </div>
            </div>
          )}
        />
      );

    case 'calendar':
      return <div className="text-[12px] text-[var(--color-ink-4)]">日历见速览页</div>;

    case 'text':
      return (
        <div className="text-[13px] leading-relaxed text-[var(--color-ink-2)]">
          {block.text}
        </div>
      );

    case 'milestones':
      return <div className="text-[12px] text-[var(--color-ink-4)]">关键节点见速览页</div>;

    default:
      return null;
  }
}

/* ---------- 表格板块 ---------- */
function TableBlock({
  block,
  editable,
  onChange
}: {
  block: Extract<Block, { type: 'table' }>;
  editable: boolean;
  onChange: (b: Block) => void;
}) {
  const setCell = (rowId: string, colId: string, v: string) => {
    onChange({
      ...block,
      rows: block.rows.map((r) =>
        r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: v } } : r
      )
    });
  };
  const setStatus = (rowId: string, v: string) => {
    onChange({
      ...block,
      rows: block.rows.map((r) => (r.id === rowId ? { ...r, status: v } : r))
    });
  };

  return (
    <div className="overflow-hidden rounded-lg border border-[var(--color-line)]">
      <table className="tbl">
        <thead>
          <tr>
            {block.columns.map((c) => (
              <th key={c.id}>{c.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {block.rows.map((row) => (
            <tr key={row.id}>
              {block.columns.map((c) => {
                if (c.type === 'status') {
                  const opts =
                    c.label === '状态'
                      ? [['b', '进行中'], ['a', '受阻'], ['n', '待启动'], ['g', '已完成'], ['r', '待决策']]
                      : [['r', '待批'], ['y', '待决策'], ['b', '待确认'], ['g', '条件触发']];
                  return (
                    <td key={c.id}>
                      {editable ? (
                        <select
                          value={row.status}
                          onChange={(e) => setStatus(row.id, e.target.value)}
                          className="h-6 rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 text-[11.5px]"
                        >
                          {opts.map(([v, l]) => (
                            <option key={v} value={v}>
                              {l}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <Badge tone={row.status === 'a' ? 'a' : row.status === 'g' ? 'g' : row.status === 'n' ? 'n' : row.status === 'r' ? 'r' : 'y'}>
                          {opts.find((o) => o[0] === row.status)?.[1] || '—'}
                        </Badge>
                      )}
                    </td>
                  );
                }
                if (c.type === 'level') {
                  const opts = [['r', '高'], ['y', '中'], ['b', '低'], ['g', '无']];
                  return (
                    <td key={c.id}>
                      <Badge tone={row.level === 'r' ? 'r' : row.level === 'y' ? 'y' : row.level === 'b' ? 'b' : 'g'}>
                        {opts.find((o) => o[0] === row.level)?.[1] || '—'}
                      </Badge>
                    </td>
                  );
                }
                if (c.type === 'date') {
                  return (
                    <td key={c.id} className="num text-[12px] text-[var(--color-ink-2)]">
                      {row.due || '—'}
                    </td>
                  );
                }
                return (
                  <td key={c.id}>
                    <Editable
                      value={row.cells?.[c.id] || ''}
                      onChange={(v) => setCell(row.id, c.id, v)}
                      multiline
                      disabled={!editable}
                      placeholder="—"
                      className="text-[12.5px] leading-relaxed text-[var(--color-ink-2)]"
                    />
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
