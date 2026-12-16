/* ============================================================
 * PM Cockpit · 共享文档模型
 * 前后端唯一真相源：服务端与浏览器跑同一份模型定义与算法。
 * ============================================================ */

/* ---------- 状态字典（与原单文件版保持一致） ---------- */
export const STATUS = {
  lvl: [['r','高'],['y','中'],['b','低'],['g','无']],
  st : [['r','待批'],['y','待决策'],['b','待确认'],['g','条件触发']],
  ex : [['b','进行中'],['a','受阻'],['n','待启动'],['g','已完成'],['r','待决策']]
};
export const NODE_STATUS = [
  ['g','已完成'],['b','进行中'],['y','等回复'],['a','受阻'],
  ['n','待启动'],['r','待批'],['p','待决策'],['o','条件触发']
];
export const TONE_COLOR = {
  g:'#16a34a', b:'#2563eb', y:'#d97706', r:'#dc2626',
  a:'#d97706', n:'#94a3b8', p:'#7c3aed', o:'#0891b2'
};
export const TIER_LEVELS = ['L0','L1','L2'];
export const CARD_FIELDS = [
  ['own','执行人'],['src','来源'],['dsc','说明'],['need','需求'],
  ['blk','卡点'],['imp','影响'],['evi','依据'],['std','完成标准'],['nod','节点']
];
export const CARD_FIELD_LABELS = {
  own:'执行人', src:'来源', dsc:'说明', need:'需求',
  blk:'卡点', imp:'影响', evi:'依据', std:'完成标准', nod:'节点'
};
/* 折叠时保留的优先级（原版 PREF） */
export const KEEP_PREF = ['需求','卡点','依据','说明','来源'];
export const DAY_TYPES = [['w','工作日'],['r','休息日'],['h','节假日']];

/* ---------- 基础工具 ---------- */
let _seq = 0;
export function uid(prefix){
  _seq = (_seq + 1) % 100000;
  return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + _seq.toString(36) +
         Math.random().toString(36).slice(2, 6);
}
export function deepClone(o){
  return typeof structuredClone === 'function'
    ? structuredClone(o)
    : JSON.parse(JSON.stringify(o));
}
export function nowISO(){ return new Date().toISOString(); }

/* ---------- 文档结构 ---------- */
export function emptyDoc(){
  return {
    version: 1,
    workspace: {
      title: '项目交付工作看板',
      owner: '',
      guide: [
        { level:'L0', text:'领导简报 —— 直属领导看：当前状态、风险点、我要他给我什么、我在做什么' },
        { level:'L1', text:'同事协同 —— 各协同方要做什么、卡在哪、什么时候要' },
        { level:'L2', text:'我的清单 —— 我的动作、完成标准与风险台账' }
      ]
    },
    tiers: [
      { id:'tier_l0', level:'L0', title:'领导简报', desc:'给直属领导的一页纸 · 状态 · 风险 · 要什么 · 在做什么', blocks:[] },
      { id:'tier_l1', level:'L1', title:'同事协同', desc:'各协同方要做什么 · 卡点 · 时点', blocks:[] },
      { id:'tier_l2', level:'L2', title:'我的清单', desc:'我的动作 · 完成标准 · 风险台账', blocks:[] }
    ],
    settings: { showGuide: true }
  };
}
export function emptyBlock(type){
  const b = { id: uid('blk'), type };
  switch(type){
    case 'status':    Object.assign(b, { tone:'y', label:'黄灯 · 可控', escalateTo:'', escalateIf:'' }); break;
    case 'kpi':       b.items = []; break;
    case 'onething':  Object.assign(b, { title:'最核心事项', body:'', why:'' }); break;
    case 'table':     Object.assign(b, { title:'', hint:'', columns:[], rows:[] }); break;
    case 'kanban':    Object.assign(b, { title:'', hint:'', columns:[], cards:[] }); break;
    case 'calendar':  Object.assign(b, { regionId:'', title:'当月日历' }); break;
    case 'text':      Object.assign(b, { text:'' }); break;
    case 'milestones':Object.assign(b, { title:'关键节点', period:'' }); break;
  }
  return b;
}
export function emptyItem(){
  return {
    id: uid('it'),
    regions: [],
    fields: { own:'', src:'', dsc:'', need:'', blk:'', imp:'', evi:'', std:'' },
    node: { st:'n', d:'' }
  };
}

/* ---------- 遍历助手 ---------- */
export function eachBlock(doc, fn){
  (doc.tiers || []).forEach(t => (t.blocks || []).forEach(b => fn(b, t)));
}
export function findBlock(doc, blockId){
  let hit = null;
  eachBlock(doc, (b, t) => { if (b.id === blockId) hit = { block:b, tier:t }; });
  return hit;
}
export function findTier(doc, tierId){
  return (doc.tiers || []).find(t => t.id === tierId) || null;
}
/** 属地过滤：regions 为空表示全局条目，所有属地可见 */
export function inScope(regions, regionId){
  if (!regionId) return true;
  if (!regions || !regions.length) return true;
  return regions.indexOf(regionId) >= 0;
}
export function scopeItems(doc, regionId){
  const out = { cards:[], rows:[], blocks:[] };
  eachBlock(doc, (b) => {
    if (b.type === 'kanban'){
      b.cards = (b.cards || []).filter(c => inScope(c.regions, regionId));
      out.cards.push(...b.cards);
    } else if (b.type === 'table'){
      b.rows = (b.rows || []).filter(r => inScope(r.regions, regionId));
      out.rows.push(...b.rows);
    } else if (inScope(b.regions, regionId)){
      out.blocks.push(b);
    }
  });
  return out;
}
/* 过滤不应改写文档本体：返回新对象 */
export function docForRegion(doc, regionId){
  if (!regionId) return deepClone(doc);
  const copy = deepClone(doc);
  eachBlock(copy, (b) => {
    if (b.type === 'kanban') b.cards = (b.cards||[]).filter(c => inScope(c.regions, regionId));
    else if (b.type === 'table') b.rows = (b.rows||[]).filter(r => inScope(r.regions, regionId));
  });
  copy.tiers = (copy.tiers||[]).map(t => ({
    ...t,
    blocks: (t.blocks||[]).filter(b => inScope(b.regions, regionId))
  }));
  return copy;
}

/* ---------- 派生指标（KPI 自动算，不手填） ---------- */
export function kanbanCounts(doc){
  const map = {};
  eachBlock(doc, (b) => {
    if (b.type !== 'kanban') return;
    (b.columns || []).forEach(c => { if (map[c.id] === undefined) map[c.id] = 0; });
    (b.cards || []).forEach(card => {
      const col = card.columnId;
      if (col === undefined || col === null) return;
      map[col] = (map[col] || 0) + 1;
    });
  });
  return map;
}
export function resolveKpis(doc){
  const counts = kanbanCounts(doc);
  const out = [];
  eachBlock(doc, (b) => {
    if (b.type !== 'kpi') return;
    (b.items || []).forEach(it => {
      let value = it.value;
      if (it.source && it.source.kind === 'kanbanColumn'){
        value = counts[it.source.ref] || 0;
      } else if (it.source && it.source.kind === 'tableRows'){
        value = (it.source.count || 0);
      }
      out.push({ ...it, value: value === undefined ? 0 : value });
    });
  });
  return out;
}

/* ---------- 日期 ---------- */
export function fmtDate(ds){
  if (!ds) return '';
  const p = String(ds).split('-');
  if (p.length !== 3) return ds;
  const t = (+p[1]) + '/' + (+p[2]);
  return (+p[0] !== new Date().getFullYear()) ? p[0] + '/' + t : t;
}
export function daysTo(ds){
  if (!ds) return null;
  const p = String(ds).split('-');
  if (p.length < 3) return null;
  const t = new Date(+p[0], (+p[1]) - 1, +p[2]);
  const n = new Date(); n.setHours(0,0,0,0);
  return Math.round((t - n) / 86400000);
}
export function dayText(d){
  if (d === null || d === undefined) return '—';
  return d < 0 ? ('已过期 ' + (-d) + ' 天') : (d + ' 天');
}
export function periodOf(dateLike){
  const d = dateLike ? new Date(dateLike) : new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
}
export function monthLabel(period){
  if (!period) return '';
  const p = period.split('-');
  if (p.length < 2) return period;
  return p[0] + ' 年 ' + (+p[1]) + ' 月';
}

/* ---------- 日历（按属地规则，不钉死） ---------- */
export function calDefault(day, region){
  const r = region || {};
  const workdays = r.workdays && r.workdays.length ? r.workdays : [1,2,3,4,5];
  const holidays = r.holidays || [];
  const key = day.getFullYear() + '-' + String(day.getMonth()+1).padStart(2,'0') + '-' + String(day.getDate()).padStart(2,'0');
  if (holidays.some(h => h.date === key)) return 'h';
  return workdays.indexOf(day.getDay()) >= 0 ? 'w' : 'r';
}
export function calTypeFor(day, region){
  const r = region || {};
  const key = day.getFullYear() + '-' + String(day.getMonth()+1).padStart(2,'0') + '-' + String(day.getDate()).padStart(2,'0');
  const ov = (r.overrides || {})[key];
  return ov || calDefault(day, r);
}
export function calLabel(t){
  const f = DAY_TYPES.find(x => x[0] === t);
  return f ? f[1] : '工作日';
}
export function nextDayType(t){
  return t === 'w' ? 'r' : (t === 'r' ? 'h' : 'w');
}

/* ---------- 语义 diff（按对象比对，不是文本行比对） ---------- */
/*
 * 注意：条目的 id 只在「所属板块内」唯一 —— 多个表格都可能有 row_1。
 * 比对时必须用「板块 ID + 条目 ID」做复合键，否则后写入的会覆盖先写入的，
 * 导致某个板块的改动与删除在月度回顾里完全看不见。
 */
function compoundKey(blockId, itemId){
  return blockId + '::' + itemId;
}
function mapCards(doc){
  const m = new Map();
  eachBlock(doc, (b) => {
    if (b.type !== 'kanban') return;
    (b.cards || []).forEach(c => {
      const f = c.fields || {};
      m.set(compoundKey(b.id, c.id), {
        rawId: c.id,
        blockId: b.id,
        kind:'card',
        name: c.title || '', columnId: c.columnId,
        node: c.node ? c.node.st : '', due: c.node ? c.node.d : '',
        /* 各字段单独记录，改了哪一项要能说清 */
        own: f.own || '', src: f.src || '', dsc: f.dsc || '',
        need: f.need || '', blk: f.blk || '', imp: f.imp || '',
        evi: f.evi || '', std: f.std || ''
      });
    });
  });
  return m;
}
function mapRows(doc){
  const m = new Map();
  eachBlock(doc, b => {
    if (b.type !== 'table') return;
    const labels = {};
    (b.columns || []).forEach(c => { labels[c.id] = c.label || c.id; });
    (b.rows || []).forEach(r => {
      const cells = {};
      let first = '';
      (b.columns || []).forEach(c => {
        const v = (r.cells && r.cells[c.id]) || '';
        cells[c.id] = v;
        if (!first && v) first = v;
      });
      m.set(compoundKey(b.id, r.id), {
        rawId: r.id,
        blockId: b.id,
        kind:'row', name: first,
        status: r.status || '', level: r.level || '', due: r.due || '',
        /* 单元格按列 id 记录，附列名以便说明改了什么 */
        cells: cells, labels: labels
      });
    });
  });
  return m;
}
/**
 * 语义 diff：返回 { added, removed, changed:[{id,kind,field,from,to}] }
 * 用于「本月变了什么」与任意两时点对比。
 */
export function diffDocs(oldDoc, newDoc){
  const added = [], removed = [], changed = [];
  const pairs = [
    [mapCards(oldDoc), mapCards(newDoc)],
    [mapRows(oldDoc), mapRows(newDoc)]
  ];
  pairs.forEach(([om, nm]) => {
    om.forEach((v, k) => {
      if (!nm.has(k)) removed.push({ id:v.rawId || k, kind:v.kind, name:v.name });
    });
    nm.forEach((v, k) => {
      if (!om.has(k)) { added.push({ id:v.rawId || k, kind:v.kind, name:v.name }); return; }
      const o = om.get(k);
      /* 行的 name 派生自首列，单独比单元格即可，避免重复上报 */
      const scalarFields = v.kind === 'row'
        ? ['status','level','due']
        : ['name','columnId','status','level','due','node'];
      scalarFields.forEach(f => {
        if (o[f] !== undefined && v[f] !== undefined && o[f] !== v[f]){
          changed.push({ id:v.rawId || k, kind:v.kind, field:f, from:o[f], to:v[f], name:v.name });
        }
      });
      /* 卡片：逐字段比对，说明改的是哪一项 */
      if (v.kind === 'card'){
        ['own','src','dsc','need','blk','imp','evi','std'].forEach(f => {
          if ((o[f] || '') !== (v[f] || '')){
            changed.push({
              id:v.rawId || k, kind:'card', field:f, from:o[f] || '', to:v[f] || '', name:v.name,
              fieldLabel: CARD_FIELD_LABELS[f] || f
            });
          }
        });
      }
      /* 表格行：逐单元格比对 */
      if (v.kind === 'row'){
        const oc = o.cells || {}, vc = v.cells || {}, labels = v.labels || {};
        Object.keys(vc).forEach(cid => {
          if ((oc[cid] || '') !== (vc[cid] || '')){
            changed.push({
              id:v.rawId || k, kind:'row', field:cid, from:oc[cid] || '', to:vc[cid] || '', name:v.name,
              fieldLabel: labels[cid] || cid
            });
          }
        });
      }
    });
  });
  return { added, removed, changed };
}

/* ---------- 月度回顾统计 ---------- */
export function monthlyStats(doc, period){
  const counts = { byNode:{}, byColumn:{} };
  eachBlock(doc, b => {
    if (b.type !== 'kanban') return;
    (b.cards || []).forEach(c => {
      const st = (c.node && c.node.st) || 'n';
      counts.byNode[st] = (counts.byNode[st] || 0) + 1;
      if (c.columnId) counts.byColumn[c.columnId] = (counts.byColumn[c.columnId] || 0) + 1;
    });
  });
  return counts;
}

/* ---------- 属地聚合（总览视图） ---------- */
/**
 * 把多个属地的文档合并为一份总览文档：
 * 同层同位的板块按类型合并 —— 表格行相加、看板卡片相加。
 * 合并进来的条目打上 origin 标记（属地名），便于识别来源。
 */
export function mergeDocs(docs, labels){
  const list = (docs || []).filter(Boolean);
  if (!list.length) return emptyDoc();
  if (list.length === 1) return deepClone(list[0]);
  const base = deepClone(list[0]);
  base.workspace = deepClone(base.workspace || {});
  for (let i = 1; i < list.length; i++){
    const d = list[i];
    const srcName = (labels && labels[i]) || '';
    for (const tier of (base.tiers || [])){
      const ot = (d.tiers || []).find(x => x.level === tier.level);
      if (!ot) continue;
      (ot.blocks || []).forEach((ob) => {
        /* 按结构找对应板块，而不是按位置 ——
           两个属地的板块结构不同时，按位置配对会整块丢掉后者的内容。 */
        const bb = (tier.blocks || []).find(x =>
          x.type === ob.type &&
          (x.title || '') === (ob.title || '') &&
          sameShape(x, ob)
        );
        if (!bb){
          /* 没有对应板块 —— 作为独立板块并入，绝不丢弃内容 */
          const extra = deepClone(ob);
          if (extra.type === 'table'){
            (extra.rows || []).forEach(r => {
              r.origin = srcName;
              r.id = srcName + '_' + r.id;
            });
          } else if (extra.type === 'kanban'){
            (extra.cards || []).forEach(c => {
              c.origin = srcName;
              c.id = srcName + '_' + c.id;
            });
          }
          tier.blocks.push(extra);
          return;
        }
        if (bb.type === 'table' && ob.type === 'table'){
          (ob.rows || []).forEach(r => {
            r.origin = srcName;
            /* 加属地前缀，避免多个属地的条目 ID 冲突 */
            r.id = srcName + '_' + r.id;
            bb.rows.push(deepClone(r));
          });
        } else if (bb.type === 'kanban' && ob.type === 'kanban'){
          (ob.cards || []).forEach(c => {
            c.origin = srcName;
            c.id = srcName + '_' + c.id;
            bb.cards.push(deepClone(c));
          });
        }
      });
    }
  }
  return base;
}

/** 两个板块是否「同一张表/同一块看板」：列（列）结构一致 */
function sameShape(a, b){
  if (a.type === 'table' && b.type === 'table'){
    const ac = (a.columns || []).map(c => c.id).sort().join(',');
    const bc = (b.columns || []).map(c => c.id).sort().join(',');
    return ac === bc;
  }
  if (a.type === 'kanban' && b.type === 'kanban'){
    const ac = (a.columns || []).map(c => c.id).sort().join(',');
    const bc = (b.columns || []).map(c => c.id).sort().join(',');
    return ac === bc;
  }
  return true;
}

/* ---------- 领导简报派生（服务端与前端共用） ---------- */
/*
 * L0 简报里的「风险点」与「我在做什么」不落库，
 * 由 L2 的风险台账与动作清单实时算出。
 * 判定依据是字段结构（有 level = 风险，有 status/due = 动作），
 * 不看板块标题，所以改标题也不会算错。
 */
export function deriveBrief(doc){
  const risks = [], actions = [];
  const l2 = (doc && doc.tiers || []).find(t => t.level === 'L2');
  (l2 && l2.blocks || []).forEach(b => {
    if (b.type !== 'table') return;
    (b.rows || []).forEach(r => {
      const cells = r.cells || {};
      const vals = Object.keys(cells).map(k => (cells[k] || '').trim());
      const first = vals.find(v => v) || '';
      if (r.level){
        risks.push({
          id: r.id, name: first, level: r.level,
          owner: vals[vals.length - 1] || '', plan: vals[2] || ''
        });
      } else if (r.status || r.due){
        actions.push({
          id: r.id, name: first, status: r.status || '', due: r.due || '',
          std: vals[vals.length - 1] || ''
        });
      }
    });
  });
  const rOrder = { r: 0, y: 1, b: 2, g: 3 };
  const aOrder = { a: 0, b: 1, n: 2, r: 3, y: 4, g: 5 };
  risks.sort((a, b) => (rOrder[a.level] ?? 9) - (rOrder[b.level] ?? 9));
  actions.sort((a, b) => (aOrder[a.status] ?? 9) - (aOrder[b.status] ?? 9));
  return { risks, actions };
}

/*
 * 按可见层级裁剪文档（只读身份用）。
 *   admin  —— 三层全可见
 *   lead   —— L0 领导简报 + L1 同事协同
 *   viewer —— 仅 L1 同事协同
 * 同时把 L2 派生的简报内容固化为 __brief 一并返回，
 * 这样 lead 看到的 L0 依然完整（风险点 / 我在做什么），
 * 只是看不到我的原始台账与动作清单。
 */
export const VISIBLE_TIERS = {
  admin:  ['L0', 'L1', 'L2'],
  lead:   ['L0', 'L1'],
  viewer: ['L1']
};

export function scopeForRole(doc, role){
  const allowed = VISIBLE_TIERS[role] || VISIBLE_TIERS.viewer;
  const copy = deepClone(doc);
  /* 简报数据先算出来（依赖 L2），再裁层级 */
  const brief = deriveBrief(copy);
  copy.tiers = (copy.tiers || []).filter(t => allowed.indexOf(t.level) >= 0);
  copy.__brief = brief;
  return copy;
}

/** 向后兼容：等价于以 viewer 身份裁剪 */
export function scopeForViewer(doc){
  return scopeForRole(doc, 'viewer');
}

/** 只补简报、不裁层级（管理账户用，保证与只读身份的简报内容一致） */
export function withBrief(doc){
  const copy = deepClone(doc);
  copy.__brief = deriveBrief(copy);
  return copy;
}

/* ---------- 导出辅助（服务端渲染与前端共用） ---------- */
export function esc(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

/** 看板卡片摘要（用于回顾与命令面板的快速定位） */
export function cardSummary(card){
  if (!card) return '';
  return (card.title || '') + ' ' + ((card.fields && (card.fields.blk || card.fields.need)) || '');
}
