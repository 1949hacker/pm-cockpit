/* ============================================================
   字段与状态字典 —— 与 shared/model.js 保持一致
   ============================================================ */

export const CARD_FIELDS: [string, string][] = [
  ['own', '执行人'],
  ['src', '来源'],
  ['dsc', '说明'],
  ['need', '需求'],
  ['blk', '卡点'],
  ['imp', '影响'],
  ['evi', '依据'],
  ['std', '完成标准'],
  ['nod', '节点']
];

export const NODE_STATUS: [string, string][] = [
  ['g', '已完成'],
  ['b', '进行中'],
  ['y', '等回复'],
  ['a', '受阻'],
  ['n', '待启动'],
  ['r', '待批'],
  ['p', '待决策'],
  ['o', '条件触发']
];

/** 动作类表用「执行状态」，决策类表用「决策状态」 */
export const EX_STATUS: [string, string][] = [
  ['b', '进行中'],
  ['a', '受阻'],
  ['n', '待启动'],
  ['g', '已完成'],
  ['r', '待决策']
];

export const ST_STATUS: [string, string][] = [
  ['r', '待批'],
  ['y', '待决策'],
  ['b', '待确认'],
  ['g', '条件触发']
];

export const LEVEL_STATUS: [string, string][] = [
  ['r', '高'],
  ['y', '中'],
  ['b', '低'],
  ['g', '无']
];

export function nodeLabel(st: string) {
  return NODE_STATUS.find((x) => x[0] === st)?.[1] || '待启动';
}

export function statusOptions(label: string): [string, string][] {
  return label === '状态' ? EX_STATUS : ST_STATUS;
}

/* ---------- 稳定 id ---------- */
let seq = 0;
export function uid(prefix: string) {
  seq = (seq + 1) % 100000;
  return (
    prefix +
    '_' +
    Date.now().toString(36) +
    '_' +
    seq.toString(36) +
    Math.random().toString(36).slice(2, 6)
  );
}
