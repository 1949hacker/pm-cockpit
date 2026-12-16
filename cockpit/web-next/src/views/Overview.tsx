import * as React from 'react';
import { Badge, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { BlockView } from '../components/Blocks';
import { Calendar } from '../components/Calendar';
import { useApp } from '../lib/store';
import { briefOf, resolveKpiMap } from '../lib/derive';
import { LEVEL_STATUS, NODE_STATUS } from '../lib/fields';
import type { Block, Region } from '../lib/types';

/* ============================================================
   L0 · 领导简报 —— 一屏看懂
   直属领导看这一页。当前状态、风险点、我需要他给我什么、我在做什么，
   全部从真实条目实时派生 —— 不用另维护一份文档，也就不会与实际进度脱节。
   ============================================================ */
export function Overview({ region }: { region?: Region }) {
  const { doc, actions, editing, role, regions } = useApp();
  const canEdit = editing && role === 'admin';
  if (!doc) return null;

  const l0 = doc.tiers.find((t) => t.level === 'L0');
  const l1 = doc.tiers.find((t) => t.level === 'L1');
  const l2 = doc.tiers.find((t) => t.level === 'L2');

  const patchBlock = (id: string, next: Block) => {
    actions.patch((d) => ({
      ...d,
      tiers: d.tiers.map((t) => ({
        ...t,
        blocks: t.blocks.map((b) => (b.id === id ? next : b))
      }))
    }));
  };

  const kpiMap = React.useMemo(() => resolveKpiMap(doc), [doc]);
  /* 简报数据：只读身份用服务端派生的 __brief，管理账户本地派生 */
  const brief = React.useMemo(() => briefOf(doc), [doc]);
  const risks = brief.risks;
  const actionsList = brief.actions;

  const statusBlock = l0?.blocks.find((b) => b.type === 'status');
  const kpiBlock = l0?.blocks.find((b) => b.type === 'kpi');
  const oneBlock = l0?.blocks.find((b) => b.type === 'onething');
  const calBlock = l0?.blocks.find((b) => b.type === 'calendar');

  /* L0 里其余板块（如「需领导拍板事项」）按普通板块渲染 */
  const otherL0 = (l0?.blocks || []).filter(
    (b) => b.type !== 'status' && b.type !== 'kpi' && b.type !== 'onething' && b.type !== 'calendar'
  );

  /* 待领导拍板：按层级聚合所有表格中处于「待批 / 待决策 / 待确认」的行。
     按状态判定而非标题匹配 —— 板块改名也不会失效。 */
  const DECISION_STATES = ['r', 'y', 'b'];
  const pendingDecisions =
    (l0?.blocks || [])
      .filter((b) => b.type === 'table')
      .reduce(
        (n, b) => n + b.rows.filter((r) => DECISION_STATES.indexOf(r.status) >= 0).length,
        0
      ) || 0;

  /* 受阻数：L2 里受阻的动作条目 */
  const blocked = actionsList.filter((a) => a.status === 'a').length;

  const calRegion =
    regions.find((r) => r.id === calBlock?.regionId) ||
    regions.find((r) => r.id === (region?.id || '')) ||
    regions[0];

  /* 「待领导拍板」条目就在本页的拍板表里，点击滚动定位过去 */
  const decisionsRef = React.useRef<HTMLDivElement | null>(null);
  const scrollToDecisions = () => {
    decisionsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const levelLabel = (v: string) =>
    LEVEL_STATUS.find((x) => x[0] === v)?.[1] || '—';
  const statusLabel = (v: string) =>
    NODE_STATUS.find((x) => x[0] === v)?.[1] || '—';

  return (
    <div className='space-y-3.5'>
      {/* 第一屏：状态 + 数字 */}
      <div className='grid grid-cols-[minmax(0,1fr)_320px] gap-3.5'>
        <div className='space-y-3.5'>
          {statusBlock && (
            <Card>
              <CardBody className='py-3.5'>
                <BlockView
                  block={statusBlock}
                  editable={canEdit}
                  onChange={(b) => patchBlock(statusBlock.id, b)}
                />
              </CardBody>
            </Card>
          )}

          {kpiBlock && (
            <Card>
              <CardBody className='py-3.5'>
                <BlockView
                  block={kpiBlock}
                  editable={canEdit}
                  onChange={(b) => patchBlock(kpiBlock.id, b)}
                  kpiMap={kpiMap}
                />
              </CardBody>
            </Card>
          )}
        </div>

        {/* 右侧：日历 + 两个关键计数 */}
        <div className='space-y-3.5'>
          <Card>
            <CardHeader title='当月日历' hint={calRegion?.name} />
            <CardBody className='py-3'>
              {calRegion ? (
                <Calendar region={calRegion} compact />
              ) : (
                <div className='text-[12px] text-[var(--color-ink-4)]'>未设置属地</div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody className='space-y-2 py-3'>
              <button
                type='button'
                onClick={scrollToDecisions}
                className='flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--color-surface-2)]'
              >
                <span className='num text-[20px] font-semibold leading-none text-[var(--color-y-ink)]'>
                  {pendingDecisions}
                </span>
                <span className='text-[12px] text-[var(--color-ink-2)]'>待领导拍板</span>
                <span className='ml-auto text-[var(--color-ink-4)]'>›</span>
              </button>
              <div className='h-px bg-[var(--color-line-soft)]' />
              <button
                type='button'
                onClick={() => actions.setView('L2')}
                className='flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--color-surface-2)]'
              >
                <span className='num text-[20px] font-semibold leading-none text-[var(--color-r-ink)]'>
                  {blocked}
                </span>
                <span className='text-[12px] text-[var(--color-ink-2)]'>我这边受阻</span>
                <span className='ml-auto text-[var(--color-ink-4)]'>›</span>
              </button>
            </CardBody>
          </Card>
        </div>
      </div>

      {/* 最核心事项 */}
      {oneBlock && (
        <Card>
          <CardHeader title='最核心事项' hint='只讲一件事：现在最该让领导拍板的是什么' />
          <CardBody>
            <BlockView
              block={oneBlock}
              editable={canEdit}
              onChange={(b) => patchBlock(oneBlock.id, b)}
            />
          </CardBody>
        </Card>
      )}

      {/* 我要他给我什么 + 我在做什么 —— 右侧派生，一眼看清 */}
      <div className='grid grid-cols-[minmax(0,1fr)_340px] gap-3.5'>
        <div className='space-y-3.5'>
          {otherL0.map((b) => (
            <div key={b.id} ref={b.type === 'table' ? decisionsRef : undefined}>
            <Card>
              <CardHeader
                title={b.type === 'table' ? b.title || '事项' : '内容'}
                hint={b.type === 'table' ? b.hint : undefined}
                right={
                  b.type === 'table' ? (
                    <Badge tone='neutral'>{b.rows.length} 项</Badge>
                  ) : undefined
                }
              />
              <CardBody className={b.type === 'table' ? 'p-0' : undefined}>
                <BlockView
                  block={b}
                  editable={canEdit}
                  onChange={(nb) => patchBlock(b.id, nb)}
                  statusKind='st'
                />
              </CardBody>
            </Card>
            </div>
          ))}
        </div>

        <div className='space-y-3.5'>
          {/* 风险点：从 L2 风险台账实时算出 */}
          <Card>
            <CardHeader title='风险点' hint='从风险台账实时汇总' />
            <CardBody className='py-2.5'>
              {risks.length === 0 ? (
                <div className='text-[12px] text-[var(--color-ink-4)]'>暂无登记风险</div>
              ) : (
                <div className='space-y-1.5'>
                  {risks.map((r) => (
                    <div
                      key={r.id}
                      className='flex items-start gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-[var(--color-surface-2)]'
                    >
                      <Badge
                        tone={r.level === 'r' ? 'r' : r.level === 'y' ? 'y' : 'b'}
                        className='mt-[1px] shrink-0'
                      >
                        {levelLabel(r.level)}
                      </Badge>
                      <div className='min-w-0 flex-1'>
                        <div className='text-[12.5px] leading-snug text-[var(--color-ink)]'>
                          {r.name || '（未命名风险）'}
                        </div>
                        {r.owner ? (
                          <div className='mt-0.5 truncate text-[11px] text-[var(--color-ink-4)]'>
                            升级对象：{r.owner}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>

          {/* 我在做什么：从 L2 动作清单实时算出 */}
          <Card>
            <CardHeader title='我在做什么' hint='从动作清单实时汇总' />
            <CardBody className='py-2.5'>
              {actionsList.length === 0 ? (
                <div className='text-[12px] text-[var(--color-ink-4)]'>暂无动作条目</div>
              ) : (
                <div className='space-y-1.5'>
                  {actionsList.map((a) => (
                    <div
                      key={a.id}
                      className='flex items-start gap-2 rounded-md px-1.5 py-1 transition-colors hover:bg-[var(--color-surface-2)]'
                    >
                      <Badge
                        tone={a.status === 'a' ? 'r' : a.status === 'g' ? 'g' : 'b'}
                        className='mt-[1px] shrink-0'
                      >
                        {statusLabel(a.status)}
                      </Badge>
                      <div className='min-w-0 flex-1'>
                        <div className='text-[12.5px] leading-snug text-[var(--color-ink)]'>
                          {a.name || '（未命名动作）'}
                        </div>
                        {a.due ? (
                          <div className='num mt-0.5 text-[11px] text-[var(--color-ink-4)]'>
                            截止 {a.due}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardBody>
          </Card>
        </div>
      </div>
    </div>
  );
}