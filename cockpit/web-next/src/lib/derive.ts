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

/* ============================================================
   领导简报派生
   向上管理不该是「另维护一份文档」—— 那必然与真实进度脱节。
   风险点与「我在做什么」一律从 L2 的真实条目实时算出。
   判定依据是字段结构（有 level = 风险，有 status/due = 动作），
   不看板块标题，所以改标题也不会算错。
   ============================================================ */

export interface RiskPoint {
  id: string;
  name: string;
  level: string;
  owner: string;
  plan: string;
}

export interface ActionItem {
  id: string;
  name: string;
  status: string;
  due: string;
  std: string;
}

/** 取一行里第一个有值的单元格（当作这条事项的标题） */
function firstText(cells: Record<string, string> | undefined): string {
  if (!cells) return '';
  for (const k of Object.keys(cells)) {
    const v = (cells[k] || '').trim();
    if (v) return v;
  }
  return '';
}

/**
 * 简报数据的唯一入口。
 * 只读身份（领导/同事）拿不到 L2，服务端会随文档带回 __brief；
 * 管理账户则直接在本地按同一套算法派生。两者结果必须一致。
 */
export function briefOf(doc: Doc | null): { risks: RiskPoint[]; actions: ActionItem[] } {
  if (doc && doc.__brief) {
    return {
      risks: (doc.__brief.risks || []) as RiskPoint[],
      actions: (doc.__brief.actions || []) as ActionItem[]
    };
  }
  return { risks: deriveRisks(doc), actions: deriveActions(doc) };
}

/** L2 里的风险台账条目（按 level 字段判定） */
export function deriveRisks(doc: Doc | null): RiskPoint[] {
  const out: RiskPoint[] = [];
  if (!doc) return out;
  const l2 = doc.tiers.find((t) => t.level === 'L2');
  (l2?.blocks || []).forEach((b) => {
    if (b.type !== 'table') return;
    b.rows.forEach((r) => {
      if (!r.level) return;
      const vals = Object.values(r.cells || {}).map((v) => (v || '').trim());
      out.push({
        id: r.id,
        name: firstText(r.cells),
        level: r.level,
        owner: vals[vals.length - 1] || '',
        plan: vals[2] || ''
      });
    });
  });
  /* 高的排前面 */
  const order: Record<string, number> = { r: 0, y: 1, b: 2, g: 3 };
  return out.sort((a, b) => (order[a.level] ?? 9) - (order[b.level] ?? 9));
}

/** L2 里的动作清单条目（按 status / due 字段判定） */
export function deriveActions(doc: Doc | null): ActionItem[] {
  const out: ActionItem[] = [];
  if (!doc) return out;
  const l2 = doc.tiers.find((t) => t.level === 'L2');
  (l2?.blocks || []).forEach((b) => {
    if (b.type !== 'table') return;
    b.rows.forEach((r) => {
      if (r.level) return; /* 有等级的是风险，不是动作 */
      if (!r.status && !r.due) return;
      const vals = Object.values(r.cells || {}).map((v) => (v || '').trim());
      out.push({
        id: r.id,
        name: firstText(r.cells),
        status: r.status,
        due: r.due,
        std: vals[vals.length - 1] || ''
      });
    });
  });
  /* 受阻排前面 */
  const order: Record<string, number> = { a: 0, b: 1, n: 2, r: 3, y: 4, g: 5 };
  return out.sort((a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9));
}