import * as React from 'react';
import { Badge, Button, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { BlockView } from './Blocks';
import { useApp } from '../lib/store';
import { Editable } from './Editable';
import * as ops from '../lib/docops';
import type { Block, Doc } from '../lib/types';

/* ============================================================
   层级板块列表 —— L1 / L2 共用
   板块可改名、可上下调序、可删除，可新增。
   ============================================================ */

const NEW_BLOCKS: { type: string; label: string; hint: string }[] = [
  { type: 'table', label: '表格', hint: '清单类内容，如拍板事项、动作清单' },
  { type: 'kanban', label: '进展看板', hint: '卡片按状态分列，可拖拽' },
  { type: 'onething', label: '核心事项', hint: '一句话讲清最该被拍板的事' },
  { type: 'status', label: '状态灯', hint: '红黄绿 + 转红条件' },
  { type: 'kpi', label: '指标卡', hint: '数字由看板自动统计' },
  { type: 'milestones', label: '关键节点', hint: '每月可验收的关口' },
  { type: 'text', label: '文字说明', hint: '纯文字段落' }
];

/** 板块标题（不同类型字段名不同，统一取） */
function blockTitle(b: Block): string {
  if ('title' in b && typeof b.title === 'string') return b.title;
  if (b.type === 'kanban') return '进展看板';
  if (b.type === 'table') return '表格';
  return '内容';
}

function blockHint(b: Block): string {
  if ('hint' in b && typeof b.hint === 'string') return b.hint;
  return '';
}

const TITLE_EDITABLE = ['table', 'kanban', 'onething', 'milestones'];

export function TierBlocks({ level }: { level: 'L1' | 'L2' }) {
  const { doc, actions, editing, role } = useApp();
  const [adding, setAdding] = React.useState(false);
  if (!doc) return null;

  const tier = doc.tiers.find((t) => t.level === level);
  if (!tier) return <Empty title={level + ' 层暂无内容'} />;

  const canEdit = editing && role === 'admin';

  const patchBlock = (id: string, next: Block) =>
    actions.patch((d: Doc) => ops.replaceBlock(d, id, () => next));

  const patchDoc = (fn: (d: Doc) => Doc) => actions.patch(fn);

  return (
    <div className='space-y-3.5'>
      {tier.blocks.length === 0 ? (
        <Empty
          title={level + ' 层还没有内容'}
          hint={canEdit ? '点下方「＋ 添加板块」开始' : undefined}
        />
      ) : null}

      {tier.blocks.map((b, i) => (
        <Card key={b.id}>
          <CardHeader
            title={
              canEdit && TITLE_EDITABLE.indexOf(b.type) >= 0 ? (
                <Editable
                  value={blockTitle(b)}
                  onChange={(v) => patchBlock(b.id, { ...b, title: v } as Block)}
                  as='span'
                  placeholder='板块标题'
                  className='font-semibold'
                />
              ) : (
                blockTitle(b)
              )
            }
            hint={blockHint(b)}
            right={
              <div className='flex items-center gap-1.5'>
                {b.type === 'table' ? <Badge tone='neutral'>{b.rows.length} 项</Badge> : null}
                {b.type === 'kanban' ? <Badge tone='neutral'>{b.cards.length} 张卡</Badge> : null}
                {canEdit ? (
                  <div className='flex items-center gap-0.5'>
                    <button
                      type='button'
                      title='上移'
                      disabled={i === 0}
                      onClick={() => patchDoc((d) => ops.moveBlock(d, b.id, -1))}
                      className='h-6 w-6 rounded text-[12px] text-[var(--color-ink-4)] transition-colors hover:bg-[var(--color-line-soft)] hover:text-[var(--color-ink-2)] disabled:opacity-30'
                    >
                      ↑
                    </button>
                    <button
                      type='button'
                      title='下移'
                      disabled={i === tier.blocks.length - 1}
                      onClick={() => patchDoc((d) => ops.moveBlock(d, b.id, 1))}
                      className='h-6 w-6 rounded text-[12px] text-[var(--color-ink-4)] transition-colors hover:bg-[var(--color-line-soft)] hover:text-[var(--color-ink-2)] disabled:opacity-30'
                    >
                      ↓
                    </button>
                    <button
                      type='button'
                      title='删除这个板块'
                      onClick={() => {
                        if (!window.confirm('删除板块「' + blockTitle(b) + '」？')) return;
                        patchDoc((d) => ops.removeBlock(d, b.id));
                      }}
                      className='h-6 w-6 rounded text-[12px] text-[var(--color-ink-4)] transition-colors hover:bg-[var(--color-r-soft)] hover:text-[var(--color-r-ink)]'
                    >
                      ✕
                    </button>
                  </div>
                ) : null}
              </div>
            }
          />
          <CardBody className={b.type === 'table' ? 'p-0' : undefined}>
            <BlockView
              block={b}
              editable={canEdit}
              onChange={(nb) => patchBlock(b.id, nb)}
              onOpenCard={(blockId, cardId) => actions.openCard(blockId, cardId)}
              statusKind={level === 'L1' ? 'st' : 'ex'}
            />
          </CardBody>
        </Card>
      ))}

      {canEdit ? (
        adding ? (
          <Card>
            <CardBody>
              <div className='mb-2 text-[12px] font-semibold text-[var(--color-ink)]'>添加板块</div>
              <div className='grid grid-cols-2 gap-1.5'>
                {NEW_BLOCKS.map((n) => (
                  <button
                    key={n.type}
                    type='button'
                    onClick={() => {
                      patchDoc((d) => ops.addBlock(d, level, ops.emptyBlock(n.type)));
                      setAdding(false);
                    }}
                    className='rounded-lg border border-[var(--color-line)] px-3 py-2 text-left transition-colors hover:border-[var(--color-brand-line)] hover:bg-[var(--color-brand-soft)]'
                  >
                    <div className='text-[12.5px] font-medium text-[var(--color-ink)]'>{n.label}</div>
                    <div className='mt-0.5 text-[11px] leading-relaxed text-[var(--color-ink-4)]'>{n.hint}</div>
                  </button>
                ))}
              </div>
              <div className='mt-2.5'>
                <Button variant='ghost' size='sm' onClick={() => setAdding(false)}>
                  取消
                </Button>
              </div>
            </CardBody>
          </Card>
        ) : (
          <button
            type='button'
            onClick={() => setAdding(true)}
            className='w-full rounded-lg border border-dashed border-[var(--color-line-strong)] py-2.5 text-[12.5px] text-[var(--color-ink-4)] transition-colors hover:border-[var(--color-brand-line)] hover:bg-[var(--color-brand-soft)] hover:text-[var(--color-brand-ink)]'
          >
            ＋ 添加板块
          </button>
        )
      ) : null}
    </div>
  );
}