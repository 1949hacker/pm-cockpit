import * as React from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  closestCorners,
  type DragStartEvent,
  type DragEndEvent
} from '@dnd-kit/core';
import { cn } from '../lib/utils';
import { Badge } from '../lib/ui';
import { nodeLabel } from '../lib/fields';
import * as ops from '../lib/docops';
import type { Block, Card } from '../lib/types';

/* ============================================================
   看板（dnd-kit）
   · 跨列拖动 = 改状态（松手即生效）
   · 同列内拖动 = 改顺序
   · 拖动中只显示紧凑卡片（标题 + 状态），长内容不挡视线
   · 拖动手柄与卡片点击（展开详情）互不干扰
   · 键盘可达：空格抓起、方向键移动、空格放下、Esc 取消
   ============================================================ */

const NODE_TONE: Record<string, any> = {
  g: 'g', b: 'b', y: 'y', a: 'a', n: 'n', r: 'r', p: 'p', o: 'o'
};

/* ---------- 可拖拽卡片 ---------- */
function DraggableCard({
  card,
  disabled,
  onOpen
}: {
  card: Card;
  disabled: boolean;
  onOpen: () => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.id,
    disabled
  });
  const tone = NODE_TONE[card.node?.st || 'n'] || 'n';
  const blocker = card.fields?.blk;
  const owner = card.fields?.own;

  return (
    <div ref={setNodeRef} className={cn('group relative', isDragging && 'opacity-30')}>
      <div
        className={cn(
          'rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]',
          'shadow-[var(--shadow-xs)] transition-shadow',
          !isDragging && 'hover:shadow-[var(--shadow-md)]'
        )}
      >
        <div className="flex items-start gap-1.5 px-2 pt-2">
          {/* 拖动手柄：独立于内容，避免与点击冲突 */}
          {!disabled && (
            <button
              type="button"
              {...listeners}
              {...attributes}
              aria-label="拖动排序"
              title="按住拖动（跨列即改状态）"
              className="mt-[1px] shrink-0 cursor-grab rounded px-0.5 text-[13px] leading-none text-[var(--color-ink-4)] opacity-0 transition-opacity hover:bg-[var(--color-line-soft)] hover:text-[var(--color-ink-2)] group-hover:opacity-100 active:cursor-grabbing"
            >
              ⠿
            </button>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="min-w-0 flex-1 cursor-pointer pr-2 text-left"
          >
            <div className="text-[12.5px] font-semibold leading-snug text-[var(--color-ink)]">
              {card.title || '未命名'}
            </div>
            {blocker ? (
              <div className="mt-1 line-clamp-2 rounded bg-[var(--color-r-soft)] px-1.5 py-0.5 text-[10.5px] leading-relaxed text-[var(--color-r-ink)]">
                卡点：{blocker}
              </div>
            ) : null}
            {owner ? (
              <div className="mt-1 truncate text-[11px] text-[var(--color-ink-4)]">
                {owner}
              </div>
            ) : null}
          </button>
          <div className="mr-2 mt-[1px] flex shrink-0 flex-col items-end gap-1">
            <Badge tone={tone} dot>
              {nodeLabel(card.node?.st || 'n')}
            </Badge>
            {card.node?.d ? (
              <span className="num text-[10.5px] text-[var(--color-ink-4)]">
                {card.node.d}
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- 可放置列 ---------- */
function DroppableColumn({
  id,
  title,
  tone,
  count,
  children
}: {
  id: string;
  title: string;
  tone: string;
  count: number;
  children: React.ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({ id });
  const dotColor =
    tone === 'g' ? 'var(--color-g)' :
    tone === 'b' ? 'var(--color-b)' :
    tone === 'y' ? 'var(--color-y)' : 'var(--color-r)';
  return (
    <div className="flex min-h-[120px] flex-col rounded-xl bg-[var(--color-line-soft)] p-2">
      <div className="mb-2 flex items-center gap-1.5 px-1">
        <span className="dot" style={{ background: dotColor }} />
        <span className="text-[12px] font-semibold text-[var(--color-ink-2)]">{title}</span>
        <span className="num ml-auto rounded-full bg-[var(--color-surface)] px-1.5 text-[10.5px] font-medium text-[var(--color-ink-3)]">
          {count}
        </span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex flex-1 flex-col gap-2 rounded-lg transition-colors',
          isOver && 'bg-[var(--color-brand-soft)] ring-1 ring-[var(--color-brand-line)]'
        )}
      >
        {children}
      </div>
    </div>
  );
}

export function Kanban({
  block,
  editable,
  onChange,
  onOpenCard
}: {
  block: Extract<Block, { type: 'kanban' }>;
  editable: boolean;
  onChange: (next: Extract<Block, { type: 'kanban' }>) => void;
  onOpenCard?: (cardId: string) => void;
}) {
  const [activeId, setActiveId] = React.useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor)
  );

  const cards = block.cards || [];
  const active = activeId ? cards.find((c) => c.id === activeId) : null;

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const cardId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;
    const card = cards.find((c) => c.id === cardId);
    if (!card) return;

    /* 落在卡片上 = 插到那张卡之前（并跟随它的列） */
    const target = cards.find((c) => c.id === overId);
    if (target) {
      if (target.id === cardId) return;
      onChange(ops.moveCardIn(block, cardId, target.id, target.columnId));
      return;
    }

    /* 落在列上 = 改状态，并落到该列末尾 */
    if (block.columns.some((c) => c.id === overId)) {
      if (card.columnId === overId) {
        /* 同列：落到列里 —— 保持相对顺序，挪到该列最后 */
        const colCards = cards.filter((c) => c.columnId === overId && c.id !== cardId);
        const last = colCards[colCards.length - 1];
        if (!last) return;
        if (last.id === cardId) return;
        onChange(ops.moveCardIn(block, cardId, last.id, overId));
      } else {
        onChange(ops.moveCardToColumnEnd(block, cardId, overId));
      }
    }
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={(e: DragStartEvent) => setActiveId(String(e.active.id))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setActiveId(null)}
    >
      <div className="grid grid-cols-4 gap-2.5">
        {block.columns.map((col) => {
          const list = cards.filter((c) => c.columnId === col.id);
          return (
            <DroppableColumn key={col.id} id={col.id} title={col.title} tone={col.tone || 'b'} count={list.length}>
              {list.map((card) => (
                <DraggableCard
                  key={card.id}
                  card={card}
                  disabled={!editable}
                  onOpen={() => onOpenCard?.(card.id)}
                />
              ))}
              {editable ? (
                <button
                  type="button"
                  onClick={() => onChange(ops.addCard(block, col.id))}
                  className="rounded-md border border-dashed border-[var(--color-line-strong)] py-1.5 text-[11.5px] text-[var(--color-ink-4)] transition-colors hover:border-[var(--color-brand-line)] hover:bg-[var(--color-surface)] hover:text-[var(--color-brand-ink)]"
                >
                  ＋ 加卡
                </button>
              ) : null}
            </DroppableColumn>
          );
        })}
      </div>

      <DragOverlay dropAnimation={null}>
        {active ? (
          <div className="drag-overlay-card w-[240px] rounded-lg border border-[var(--color-brand)] bg-[var(--color-surface)] px-2.5 py-2">
            <div className="flex items-center gap-2">
              <span className="text-[12.5px] font-semibold text-[var(--color-ink)]">
                {active.title || '未命名'}
              </span>
              <Badge tone={NODE_TONE[active.node?.st || 'n'] || 'n'} dot className="ml-auto">
                {nodeLabel(active.node?.st || 'n')}
              </Badge>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
