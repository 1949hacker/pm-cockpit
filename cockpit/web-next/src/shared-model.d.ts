/**
 * 共享文档模型（cockpit/shared/model.js）的 TypeScript 声明
 *
 * 前后端必须跑同一份算法 —— KPI 数字在前端算一套、后端算另一套，
 * 会出现「速览里的数字和月度回顾里的数字对不上」。
 * 因此前端直接 import 共享模型，不再复制实现。
 *
 * 用通配符而非相对路径：相对路径的 ambient module 声明不被 TypeScript 接受，
 * 而 '*shared/model.js' 能匹配 '../../../shared/model.js' 这样的实际引用。
 */

declare module '*shared/model.js' {
  /* ---------- 派生指标 ---------- */
  /** 看板各列的卡片数，键为列 id */
  export function kanbanCounts(doc: unknown): Record<string, number>;

  /** KPI 指标，value 已按 source 解析完毕（不落库，实时算） */
  export interface SharedKpiItem {
    id: string;
    label: string;
    tone: string;
    value?: number;
    source?: { kind: string; ref?: string; count?: number };
  }
  export function resolveKpis(doc: unknown): Array<SharedKpiItem & { value: number }>;

  /* ---------- 文档结构 ---------- */
  export function emptyDoc(): unknown;
  export function emptyBlock(type: string): unknown;
  export function emptyItem(): unknown;
  export function deepClone<T>(o: T): T;
  export function uid(prefix?: string): string;
  export function nowISO(): string;

  /* ---------- 遍历助手 ---------- */
  export function eachBlock(doc: unknown, fn: (block: any, tier: any) => void): void;
  export function findBlock(
    doc: unknown,
    blockId: string
  ): { block: any; tier: any } | null;
  export function findTier(doc: unknown, tierId: string): any;
  export function inScope(regions: string[] | undefined, regionId: string): boolean;
  export function scopeItems(doc: unknown, regionId: string): {
    cards: any[];
    rows: any[];
    blocks: any[];
  };
  export function docForRegion(doc: unknown, regionId: string): any;

  /* ---------- 日期 ---------- */
  export function fmtDate(ds: string): string;
  export function daysTo(ds: string): number | null;
  export function dayText(d: number | null | undefined): string;
  export function periodOf(dateLike?: string | Date): string;
  export function monthLabel(period: string): string;

  /* ---------- 语义 diff ---------- */
  export interface DiffEntry {
    id: string;
    kind: string;
    name?: string;
    field?: string;
    fieldLabel?: string;
    from?: string;
    to?: string;
  }
  export function diffDocs(
    oldDoc: unknown,
    newDoc: unknown
  ): { added: DiffEntry[]; removed: DiffEntry[]; changed: DiffEntry[] };

  /* ---------- 统计与合并 ---------- */
  export function monthlyStats(doc: unknown, period: string): {
    byNode: Record<string, number>;
    byColumn: Record<string, number>;
  };
  export function mergeDocs(docs: unknown[], labels?: string[]): any;
}