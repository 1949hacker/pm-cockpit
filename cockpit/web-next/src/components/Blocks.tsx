import * as React from 'react';
import { Badge, Button, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { Editable } from './Editable';
import { Kanban } from './Kanban';
import { cn } from '../lib/utils';
import { EX_STATUS, LEVEL_STATUS, NODE_STATUS, ST_STATUS, nodeLabel } from '../lib/fields';
import { MilestonesPanel } from './MilestonesPanel';
import * as ops from '../lib/docops';
import type { Block, Card as CardModel, Region, TableBlock } from '../lib/types';

/* ============================================================
   板块渲染 —— 与文档模型一一对应
   ============================================================ */

export function BlockView({
  block,
  editable,
  onChange,
  region,
  kpiMap,
  onOpenCard,
  statusKind
}: {
  block: Block;
  editable: boolean;
  onChange: (b: Block) => void;
  region?: Region;
  kpiMap?: Record<string, number>;
  onOpenCard?: (blockId: string, cardId: string) => void;
  /** 状态列的语义：决策类（待批/待决策/待确认）还是执行类（进行中/受阻…） */
  statusKind?: 'st' | 'ex';
}) {
  switch (block.type) {
    case 'status':
      return (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <Badge
            tone={block.tone === 'r' ? 'r' : block.tone === 'g' ? 'g' : 'y'}
            className="px-2.5 py-1 text-[13px]"
          >
            {editable ? (
              <Editable
                value={block.label}
                onChange={(v) => onChange({ ...block, label: v })}
                as="span"
                className="font-semibold"
              />
            ) : (
              block.label
            )}
          </Badge>
          {block.escalateIf || editable ? (
            <div className="text-[12px] text-[var(--color-ink-3)]">
              转为红灯的条件：
              {editable ? (
                <Editable
                  value={block.escalateIf || ''}
                  onChange={(v) => onChange({ ...block, escalateIf: v })}
                  as="span"
                  placeholder="例：资源审批 3 日未回复"
                  className="text-[var(--color-ink-2)]"
                />
              ) : (
                <span className="text-[var(--color-ink-2)]">{block.escalateIf}</span>
              )}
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
                {editable ? (
                  <Editable
                    value={it.label}
                    onChange={(v) =>
                      onChange({
                        ...block,
                        items: block.items.map((x) => (x.id === it.id ? { ...x, label: v } : x))
                      })
                    }
                    as="span"
                    placeholder="指标名"
                  />
                ) : (
                  it.label
                )}
              </div>
            </div>
          ))}
        </div>
      );

    case 'onething':
      return (
        <div className="rounded-lg border-l-[3px] border-l-[var(--color-y)] border-y border-r border-[var(--color-line)] bg-[var(--color-y-soft)] px-4 py-3.5">
          <div className="text-[11.5px] font-semibold tracking-wide text-[var(--color-y-ink)]">
            {editable ? (
              <Editable
                value={block.title}
                onChange={(v) => onChange({ ...block, title: v })}
                as="span"
                className="font-semibold tracking-wide"
              />
            ) : (
              block.title
            )}
          </div>
          <div className="mt-1.5 text-[13.5px] leading-relaxed text-[var(--color-ink)]">
            {editable ? (
              <Editable
                value={block.body}
                onChange={(v) => onChange({ ...block, body: v })}
                multiline
                placeholder="现在最该被拍板的是什么？"
              />
            ) : (
              block.body
            )}
          </div>
          {block.why || editable ? (
            <div className="mt-2 text-[12px] leading-relaxed text-[var(--color-ink-2)]">
              {editable ? (
                <Editable
                  value={block.why || ''}
                  onChange={(v) => onChange({ ...block, why: v })}
                  multiline
                  placeholder="为什么是它（因果链）"
                />
              ) : (
                block.why
              )}
            </div>
          ) : null}
        </div>
      );

    case 'table':
      return (
        <TableBlock
          block={block}
          editable={editable}
          onChange={onChange}
          statusKind={statusKind}
        />
      );

    case 'kanban':
      return (
        <Kanban
          block={block}
          editable={editable}
          onChange={onChange}
          onOpenCard={(cardId) => onOpenCard?.(block.id, cardId)}
        />
      );

    case 'calendar':
      return <div className="text-[12px] text-[var(--color-ink-4)]">日历见速览页</div>;

    case 'text':
      return (
        <div className="text-[13px] leading-relaxed text-[var(--color-ink-2)]">
          {editable ? (
            <Editable
              value={block.text}
              onChange={(v) => onChange({ ...block, text: v })}
              multiline
              placeholder="补充说明"
            />
          ) : (
            block.text
          )}
        </div>
      );

    case 'milestones':
      return <MilestonesPanel editable={editable} />;

    default:
      return null;
  }
}

/* ---------- 表格板块 ---------- */
function TableBlock({
  block,
  editable,
  onChange,
  statusKind
}: {
  block: TableBlock;
  editable: boolean;
  onChange: (b: Block) => void;
  statusKind?: 'st' | 'ex';
}) {
  const setCell = (rowId: string, colId: string, v: string) =>
    onChange(ops.setCell(block, rowId, colId, v));
  const setStatus = (rowId: string, v: string) =>
    onChange(ops.setRowStatus(block, rowId, v));
  const setLevel = (rowId: string, v: string) =>
    onChange(ops.setRowLevel(block, rowId, v));
  const setDue = (rowId: string, v: string) =>
    onChange(ops.setRowDue(block, rowId, v));

  return (
    <div>
      <div className="overflow-hidden rounded-lg border border-[var(--color-line)]">
        <table className="tbl">
          <thead>
            <tr>
              {block.columns.map((c) => (
                <th key={c.id}>
                  {editable ? (
                    <span className="group inline-flex items-center gap-1">
                      <Editable
                        value={c.label}
                        onChange={(v) => onChange(ops.renameColumn(block, c.id, v))}
                        as="span"
                        className="text-[11px] font-semibold"
                      />
                      <button
                        type="button"
                        title="删除这一列"
                        onClick={() => onChange(ops.removeColumn(block, c.id))}
                        className="text-[11px] text-[var(--color-ink-4)] opacity-0 transition-opacity hover:text-[var(--color-r)] group-hover:opacity-100"
                      >
                        ✕
                      </button>
                    </span>
                  ) : (
                    c.label
                  )}
                </th>
              ))}
              {editable ? (
                <th className="w-[64px]">
                  <button
                    type="button"
                    onClick={() => onChange(ops.addColumn(block, '新列'))}
                    title="加一列"
                    className="text-[11px] font-normal text-[var(--color-ink-4)] hover:text-[var(--color-brand)]"
                  >
                    ＋列
                  </button>
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row) => (
              <tr key={row.id} className="group">
                {block.columns.map((c) => {
                  if (c.type === 'status') {
                    /* 决策类表（L1）与执行类表（L2）的状态语义不同，
                       由调用方按层级指定，不靠列标题文字判断 —— 标题可改。 */
                    const opts = statusKind === 'st' ? ST_STATUS : EX_STATUS;
                    return (
                      <td key={c.id}>
                        {editable ? (
                          <select
                            value={row.status}
                            onChange={(e) => setStatus(row.id, e.target.value)}
                            className="h-6 rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 text-[11.5px]"
                          >
                            <option value="">—</option>
                            {opts.map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge
                            tone={
                              row.status === 'a' ? 'a' :
                              row.status === 'g' ? 'g' :
                              row.status === 'n' ? 'n' :
                              row.status === 'r' ? 'r' :
                              row.status === 'b' ? 'b' : 'neutral'
                            }
                          >
                            {opts.find((o) => o[0] === row.status)?.[1] || '—'}
                          </Badge>
                        )}
                      </td>
                    );
                  }
                  if (c.type === 'level') {
                    return (
                      <td key={c.id}>
                        {editable ? (
                          <select
                            value={row.level}
                            onChange={(e) => setLevel(row.id, e.target.value)}
                            className="h-6 rounded border border-[var(--color-line)] bg-[var(--color-surface)] px-1 text-[11.5px]"
                          >
                            <option value="">—</option>
                            {LEVEL_STATUS.map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <Badge
                            tone={
                              row.level === 'r' ? 'r' :
                              row.level === 'y' ? 'y' :
                              row.level === 'b' ? 'b' : 'g'
                            }
                          >
                            {LEVEL_STATUS.find((o) => o[0] === row.level)?.[1] || '—'}
                          </Badge>
                        )}
                      </td>
                    );
                  }
                  if (c.type === 'date') {
                    return (
                      <td key={c.id}>
                        {editable ? (
                          <input
                            value={row.due || ''}
                            onChange={(e) => setDue(row.id, e.target.value)}
                            placeholder="—"
                            className="num w-full rounded border border-transparent bg-transparent px-1.5 py-0.5 text-[12px] text-[var(--color-ink-2)] hover:border-[var(--color-line)] focus:border-[var(--color-brand)] focus:outline-none"
                          />
                        ) : (
                          <span className="num text-[12px] text-[var(--color-ink-2)]">
                            {row.due || '—'}
                          </span>
                        )}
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
                {editable ? (
                  <td className="w-[64px] text-right">
                    <button
                      type="button"
                      title="删除这一行"
                      onClick={() => onChange(ops.removeRow(block, row.id))}
                      className="text-[11px] text-[var(--color-ink-4)] opacity-0 transition-opacity hover:text-[var(--color-r)] group-hover:opacity-100"
                    >
                      ✕
                    </button>
                  </td>
                ) : null}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editable ? (
        <button
          type="button"
          onClick={() => onChange(ops.addRow(block))}
          className="mt-1.5 w-full rounded-md border border-dashed border-[var(--color-line-strong)] py-1.5 text-[12px] text-[var(--color-ink-4)] transition-colors hover:border-[var(--color-brand-line)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-ink)]"
        >
          ＋ 加一行
        </button>
      ) : null}
    </div>
  );
}
