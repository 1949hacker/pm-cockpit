import type { Block, Card, Doc, KanbanBlock, Row, TableBlock, Tier } from './types';
import { uid } from './fields';

/* ============================================================
   文档操作 —— 纯函数，不碰状态
   所有增删改都走这里，保证「改文档」只有一条路径。
   ============================================================ */

export function findTier(doc: Doc, level: string): Tier | undefined {
  return doc.tiers.find((t) => t.level === level);
}

/** 用函数替换某个板块（按 id） */
export function replaceBlock(doc: Doc, blockId: string, fn: (b: Block) => Block): Doc {
  return {
    ...doc,
    tiers: doc.tiers.map((t) => ({
      ...t,
      blocks: t.blocks.map((b) => (b.id === blockId ? fn(b) : b))
    }))
  };
}

/** 定位板块所在层级 */
export function locateBlock(doc: Doc, blockId: string) {
  for (const t of doc.tiers) {
    const b = t.blocks.find((x) => x.id === blockId);
    if (b) return { tier: t, block: b };
  }
  return null;
}

/* ---------- 表格 ---------- */
export function addRow(block: TableBlock, cells?: Record<string, string>): TableBlock {
  const row: Row = {
    id: uid('row'),
    regions: [],
    cells: cells || {},
    status: '',
    level: '',
    due: ''
  };
  return { ...block, rows: [...block.rows, row] };
}

export function removeRow(block: TableBlock, rowId: string): TableBlock {
  return { ...block, rows: block.rows.filter((r) => r.id !== rowId) };
}

export function setRowStatus(block: TableBlock, rowId: string, status: string): TableBlock {
  return {
    ...block,
    rows: block.rows.map((r) => (r.id === rowId ? { ...r, status } : r))
  };
}

export function setRowLevel(block: TableBlock, rowId: string, level: string): TableBlock {
  return {
    ...block,
    rows: block.rows.map((r) => (r.id === rowId ? { ...r, level } : r))
  };
}

export function setRowDue(block: TableBlock, rowId: string, due: string): TableBlock {
  return {
    ...block,
    rows: block.rows.map((r) => (r.id === rowId ? { ...r, due } : r))
  };
}

export function setCell(block: TableBlock, rowId: string, colId: string, v: string): TableBlock {
  return {
    ...block,
    rows: block.rows.map((r) =>
      r.id === rowId ? { ...r, cells: { ...r.cells, [colId]: v } } : r
    )
  };
}

export function addColumn(block: TableBlock, label: string): TableBlock {
  const id = uid('c');
  return {
    ...block,
    columns: [...block.columns, { id, label, type: 'text' }],
    rows: block.rows.map((r) => ({ ...r, cells: { ...r.cells, [id]: '' } }))
  };
}

export function removeColumn(block: TableBlock, colId: string): TableBlock {
  return {
    ...block,
    columns: block.columns.filter((c) => c.id !== colId),
    rows: block.rows.map((r) => {
      const cells = { ...r.cells };
      delete cells[colId];
      return { ...r, cells };
    })
  };
}

export function renameColumn(block: TableBlock, colId: string, label: string): TableBlock {
  return {
    ...block,
    columns: block.columns.map((c) => (c.id === colId ? { ...c, label } : c))
  };
}

/* ---------- 看板 ---------- */
export function addCard(block: KanbanBlock, columnId: string, title?: string): KanbanBlock {
  const card: Card = {
    id: uid('card'),
    regions: [],
    title: title || '新卡片',
    columnId,
    fields: { own: '', src: '', dsc: '', need: '', blk: '', imp: '', evi: '', std: '', nod: '' },
    node: { st: 'n', d: '' }
  };
  return { ...block, cards: [...block.cards, card] };
}

export function removeCard(block: KanbanBlock, cardId: string): KanbanBlock {
  return { ...block, cards: block.cards.filter((c) => c.id !== cardId) };
}

export function setCard(block: KanbanBlock, cardId: string, patch: Partial<Card>): KanbanBlock {
  return {
    ...block,
    cards: block.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
  };
}

export function setCardField(
  block: KanbanBlock,
  cardId: string,
  key: string,
  value: string
): KanbanBlock {
  return {
    ...block,
    cards: block.cards.map((c) =>
      c.id === cardId ? { ...c, fields: { ...c.fields, [key]: value } } : c
    )
  };
}

/** 看板内排序：把 cardId 移到 targetId 之前（同列内或跨列） */
export function moveCardIn(
  block: KanbanBlock,
  cardId: string,
  targetId: string,
  targetColumnId: string
): KanbanBlock {
  const cards = block.cards.filter((c) => c.id !== cardId);
  const moved: Card = { ...block.cards.find((c) => c.id === cardId)! };
  moved.columnId = targetColumnId;
  const idx = cards.findIndex((c) => c.id === targetId);
  if (idx < 0) return { ...block, cards: [...cards, moved] };
  cards.splice(idx, 0, moved);
  return { ...block, cards };
}

/**
 * 把卡片移到某一列的末尾。
 * 跨列拖动时必须走这里：只改 columnId 会让卡片保留原来的全局下标，
 * 在目标列里就会落到一个莫名其妙的位置（常常是第一个）。
 */
export function moveCardToColumnEnd(
  block: KanbanBlock,
  cardId: string,
  targetColumnId: string
): KanbanBlock {
  const src = block.cards.find((c) => c.id === cardId);
  if (!src) return block;
  const cards = block.cards.filter((c) => c.id !== cardId);
  const moved: Card = { ...src, columnId: targetColumnId };
  cards.push(moved);
  return { ...block, cards };
}

/* ---------- 板块 ---------- */
export function addBlock(doc: Doc, tierLevel: string, block: Block): Doc {
  return {
    ...doc,
    tiers: doc.tiers.map((t) =>
      t.level === tierLevel ? { ...t, blocks: [...t.blocks, block] } : t
    )
  };
}

export function removeBlock(doc: Doc, blockId: string): Doc {
  return {
    ...doc,
    tiers: doc.tiers.map((t) => ({
      ...t,
      blocks: t.blocks.filter((b) => b.id !== blockId)
    }))
  };
}

/** 板块在层内上移 / 下移 */
export function moveBlock(doc: Doc, blockId: string, dir: -1 | 1): Doc {
  return {
    ...doc,
    tiers: doc.tiers.map((t) => {
      const i = t.blocks.findIndex((b) => b.id === blockId);
      if (i < 0) return t;
      const j = i + dir;
      if (j < 0 || j >= t.blocks.length) return t;
      const blocks = [...t.blocks];
      [blocks[i], blocks[j]] = [blocks[j], blocks[i]];
      return { ...t, blocks };
    })
  };
}

/* ---------- 空板块工厂 ---------- */
export function emptyBlock(type: string): Block {
  const b: any = { id: uid('blk'), type };
  switch (type) {
    case 'status':
      Object.assign(b, { tone: 'y', label: '黄灯 · 可控', escalateIf: '' });
      break;
    case 'kpi':
      b.items = [];
      break;
    case 'onething':
      Object.assign(b, { title: '最核心事项', body: '', why: '' });
      break;
    case 'table':
      Object.assign(b, {
        title: '',
        hint: '',
        /* 列 ID 必须唯一：KPI 按看板列 id 统计，
           若新表沿用 c1/c2，会与主看板的同名列撞车，数字就错了。 */
        columns: [
          { id: uid('col'), label: '事项', type: 'text' },
          { id: uid('col'), label: '状态', type: 'status' }
        ],
        rows: []
      });
      break;
    case 'kanban':
      Object.assign(b, {
        title: '进展看板',
        hint: '',
        columns: [
          { id: uid('col'), title: '进行中', tone: 'b' },
          { id: uid('col'), title: '受阻', tone: 'a' },
          { id: uid('col'), title: '已完成', tone: 'g' }
        ],
        cards: []
      });
      break;
    case 'text':
      b.text = '';
      break;
    case 'milestones':
      Object.assign(b, { title: '关键节点', period: '' });
      break;
  }
  return b as Block;
}
