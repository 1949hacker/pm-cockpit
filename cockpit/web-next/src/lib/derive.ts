import type { Doc, KpiItem } from './types';

/* ============================================================
   派生指标
   KPI 数字不落库，一律由看板列实时算出：
   · 拖拽换列后数字立即更新，无需回服务器
   · 与后端 resolveKpis 同一套算法
   ============================================================ */
export function kanbanCounts(doc: Doc | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!doc) return out;
  doc.tiers.forEach((t) =>
    t.blocks.forEach((b) => {
      if (b.type !== 'kanban') return;
      b.columns.forEach((c) => {
        if (out[c.id] === undefined) out[c.id] = 0;
      });
      b.cards.forEach((card) => {
        if (card.columnId) out[card.columnId] = (out[card.columnId] || 0) + 1;
      });
    })
  );
  return out;
}

export function resolveKpiMap(doc: Doc | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!doc) return out;
  const counts = kanbanCounts(doc);
  doc.tiers.forEach((t) =>
    t.blocks.forEach((b) => {
      if (b.type !== 'kpi') return;
      b.items.forEach((it: KpiItem) => {
        if (it.source && it.source.kind === 'kanbanColumn' && it.source.ref) {
          out[it.id] = counts[it.source.ref] || 0;
        } else if (it.source && it.source.kind === 'tableRows') {
          /* 与服务端 resolveKpis 保持一致：行数来源取 source.count */
          out[it.id] = (it.source as any).count || 0;
        } else {
          out[it.id] = it.value || 0;
        }
      });
    })
  );
  return out;
}
