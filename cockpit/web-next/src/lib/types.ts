/* ============================================================
   文档模型类型 —— 与 shared/model.js 保持一致
   ============================================================ */

export type Tone = 'g' | 'b' | 'y' | 'r' | 'a' | 'n' | 'p' | 'o';

export interface Region {
  id: string;
  name: string;
  code: string;
  color: string;
  tz: string;
  sortOrder: number;
  settings: {
    workdays?: number[];
    holidays?: { date: string; name: string }[];
    overrides?: Record<string, 'w' | 'r' | 'h'>;
  };
}

export interface CardNode { st: string; d: string; }

export interface Card {
  id: string;
  regions: string[];
  title: string;
  columnId: string;
  fields: Record<string, string>;
  node: CardNode;
}

export interface Row {
  id: string;
  regions: string[];
  cells: Record<string, string>;
  status: string;
  level: string;
  due: string;
}

export interface Column { id: string; title: string; tone?: string; }

export type Block =
  | { id: string; type: 'status'; tone: string; label: string; escalateIf: string }
  | { id: string; type: 'kpi'; items: KpiItem[] }
  | { id: string; type: 'onething'; title: string; body: string; why: string }
  | { id: string; type: 'table'; title: string; hint: string; columns: Col[]; rows: Row[] }
  | { id: string; type: 'kanban'; title: string; hint: string; columns: Column[]; cards: Card[] }
  | { id: string; type: 'calendar'; title: string; regionId: string }
  | { id: string; type: 'text'; text: string }
  | { id: string; type: 'milestones'; title: string; period: string };

export interface Col { id: string; label: string; type?: string; }

export type TableBlock = Extract<Block, { type: 'table' }>;
export type KanbanBlock = Extract<Block, { type: 'kanban' }>;
export type MilestonesBlock = Extract<Block, { type: 'milestones' }>;
export interface KpiItem {
  id: string;
  label: string;
  tone: string;
  value?: number;
  source?: { kind: string; ref?: string };
}

export interface Tier {
  id: string;
  level: string;
  title: string;
  desc: string;
  blocks: Block[];
}

export interface Workspace {
  title: string;
  owner: string;
  guide: { level: string; text: string }[];
}

export interface Doc {
  version: number;
  workspace: Workspace;
  tiers: Tier[];
  settings: { showGuide?: boolean };
  /** 服务端派生的简报数据（风险点 / 我在做什么）。
   *  只读身份拿不到 L2，靠这里拿到完整简报。 */
  __brief?: BriefData;
}

export interface BriefData {
  risks: Array<{
    id: string;
    name: string;
    level: string;
    owner: string;
    plan: string;
  }>;
  actions: Array<{
    id: string;
    name: string;
    status: string;
    due: string;
    std: string;
  }>;
}

export interface Milestone {
  id: string;
  region_id: string;
  title: string;
  period: string;
  due_date: string;
  status: string;
  note: string;
}

export interface Revision {
  id: string;
  region_id: string;
  rev: number;
  label: string;
  kind: string;
  created_at: string;
}

export interface DiffRow {
  id: string;
  kind: string;
  name?: string;
  field?: string;
  fieldLabel?: string;
  from?: string;
  to?: string;
}

export interface ReviewData {
  region: string;
  period: string;
  stats: { byNode: Record<string, number>; byColumn: Record<string, number> };
  milestones: Milestone[];
  diff: { added: DiffRow[]; removed: DiffRow[]; changed: DiffRow[] };
  kpis: KpiItem[];
}
