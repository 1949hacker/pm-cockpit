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
import type { Block, Card } from '../lib/types';

/* ============================================================
   看板（dnd-kit）
   · 跨列拖动 = 改状态（松手即生效）
   · 拖动中只显示紧凑卡片（标题 + 状态），长内容不挡视线
   · 拖动手柄与卡片点击（展开/收起）互不干扰
   · 键盘可达：空格抓起、方向键移动、空格放下、Esc 取消
   ============================================================ */

const NODE_LABEL: Record<string, string> = {
  g: '已完成', b: '进行中', y: '等回复', a: '受阻',
  n: '待启动', r: '待批', p: '待决策', o: '条件触发'
};
const NODE_TONE: Record<string, any> = {
  已完成: 'g', 进行中: 'b', 等回复: 'y', 受阻: 'a',
  待启动: 'n', 待批: 'r', 待决策: 'p', 条件触发: 'o'
};

function nodeLabel(st: string) {
  return NODE_LABEL[st] || '待启动';
}

/* ---------- 可拖拽卡片 ---------- */
function DraggableCard({
  card,
  disabled,
  isOpen,
  onToggle,
  children
}: {
  card: Card;
  disabled: boolean;
  isOpen: boolean;
  onToggle: () => void;
  children?: React.ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: card.id,
    disabled
  });
  const tone = NODE_TONE[nodeLabel(card.node?.st || 'n')] || 'n';

  return (
    <div
      ref={setNodeRef}
      className={cn('group relative', isDragging && 'opacity-30')}
    >
      <div
        className={cn(
          'rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)]',
          'shadow-[var(--shadow-xs)] transition-shadow',
          !isDragging && 'hover:shadow-[var(--shadow-md)]'
        )}
      >
        <div className="flex items-start gap-1.5 px-2 pt-2">
          {/* 拖动手柄：独立于内容，避免与点击展开冲突 */}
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
          <div
            className="min-w-0 flex-1 cursor-pointer pr-2"
            onClick={onToggle}
          >
            <div className="text-[12.5px] font-semibold leading-snug text-[var(--color-ink)]">
              {card.title || '未命名'}
            </div>
            {card.fields?.own ? (
              <div className="mt-0.5 truncate text-[11px] text-[var(--color-ink-4)]">
                {card.fields.own}
              </div>
            ) : null}
          </div>
          <Badge tone={tone} dot className="mr-2 mt-[1px] shrink-0">
            {nodeLabel(card.node?.st || 'n')}
          </Badge>
        </div>
        {isOpen && children ? (
          <div className="px-2.5 pb-2.5 pt-2">{children}</div>
        ) : null}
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
  renderCard
}: {
  block: Extract<Block, { type: 'kanban' }>;
  editable: boolean;
  onChange: (next: Extract<Block, { type: 'kanban' }>) => void;
  renderCard?: (card: Card) => React.ReactNode;
}) {
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [collapsed, setCollapsed] = React.useState<Record<string, boolean>>({});

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor)
  );

  const cards = block.cards || [];
  const active = activeId ? cards.find((c) => c.id === activeId) : null;

  const moveCard = (cardId: string, toCol: string) => {
    const card = cards.find((c) => c.id === cardId);
    if (!card || card.columnId === toCol) return;
    onChange({
      ...block,
      cards: cards.map((c) => (c.id === cardId ? { ...c, columnId: toCol } : c))
    });
  };

  const onDragEnd = (e: DragEndEvent) => {
    setActiveId(null);
    const cardId = String(e.active.id);
    const overId = e.over ? String(e.over.id) : null;
    if (!overId) return;
    if (block.columns.some((c) => c.id === overId)) moveCard(cardId, overId);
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
                  isOpen={!collapsed[card.id]}
                  onToggle={() => setCollapsed((s) => ({ ...s, [card.id]: !!s[card.id] }))}
                >
                  {renderCard ? renderCard(card) : null}
                </DraggableCard>
              ))}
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
              <Badge tone={NODE_TONE[nodeLabel(active.node?.st || 'n')] || 'n'} dot className="ml-auto">
                {nodeLabel(active.node?.st || 'n')}
              </Badge>
            </div>
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
