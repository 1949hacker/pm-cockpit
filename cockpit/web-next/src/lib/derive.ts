import {
  kanbanCounts as sharedKanbanCounts,
  resolveKpis as sharedResolveKpis
} from '../../../shared/model.js';
import type { Doc } from './types';

/* ============================================================
   派生指标
   KPI 数字不落库，一律由看板列实时算出：
   · 拖拽换列后数字立即更新，无需回服务器
   · 直接复用 shared/model.js —— 前后端跑同一份算法，
     避免「速览里的数字」与「月度回顾里的数字」对不上。
   ============================================================ */

export function kanbanCounts(doc: Doc | null): Record<string, number> {
  if (!doc) return {};
  return sharedKanbanCounts(doc);
}

export function resolveKpiMap(doc: Doc | null): Record<string, number> {
  const out: Record<string, number> = {};
  if (!doc) return out;
  sharedResolveKpis(doc).forEach((it) => {
    out[it.id] = it.value;
  });
  return out;
}