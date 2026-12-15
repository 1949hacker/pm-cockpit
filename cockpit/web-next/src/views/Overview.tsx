import * as React from 'react';
import { Badge, Card, CardBody, CardHeader, Empty, Button } from '../lib/ui';
import { BlockView } from '../components/Blocks';
import { Calendar } from '../components/Calendar';
import { Editable } from '../components/Editable';
import { useApp } from '../lib/store';
import { resolveKpiMap } from '../lib/derive';
import type { Block, Region } from '../lib/types';

/* ============================================================
   L0 速览 —— 一屏看完
   给最高领导：30 秒内知道结论、风险、待决策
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

  const statusBlock = l0?.blocks.find((b) => b.type === 'status');
  const kpiBlock = l0?.blocks.find((b) => b.type === 'kpi');
  const oneBlock = l0?.blocks.find((b) => b.type === 'onething');
  const calBlock = l0?.blocks.find((b) => b.type === 'calendar');

  /* 待决策数：L1 层所有表格中处于「待批 / 待决策 / 待确认」的行。
     按层级聚合而非标题匹配 —— 板块标题可改，计数不能跟着失效。 */
  const DECISION_STATES = ['r', 'y', 'b'];
  const pendingDecisions =
    (l1?.blocks || [])
      .filter((b) => b.type === 'table')
      .reduce(
        (n, b) => n + b.rows.filter((r) => DECISION_STATES.indexOf(r.status) >= 0).length,
        0
      ) || 0;

  /* 受阻数：L2 层所有表格中状态为「受阻」的行 */
  const blocked =
    (l2?.blocks || [])
      .filter((b) => b.type === 'table')
      .reduce((n, b) => n + b.rows.filter((r) => r.status === 'a').length, 0) || 0;

  const calRegion =
    regions.find((r) => r.id === calBlock?.regionId) ||
    regions.find((r) => r.id === (region?.id || '')) ||
    regions[0];

  return (
    <div className="space-y-3.5">
      {/* 第一屏：状态 + 数字 */}
      <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-3.5">
        <div className="space-y-3.5">
          {statusBlock && (
            <Card>
              <CardBody className="py-3.5">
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
              <CardBody className="py-3.5">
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
        <div className="space-y-3.5">
          <Card>
            <CardHeader title="当月日历" hint={calRegion?.name} />
            <CardBody className="py-3">
              {calRegion ? (
                <Calendar region={calRegion} compact />
              ) : (
                <div className="text-[12px] text-[var(--color-ink-4)]">未设置属地</div>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody className="space-y-2 py-3">
              <button
                type="button"
                onClick={() => actions.setView('L1')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--color-surface-2)]"
              >
                <span className="num text-[20px] font-semibold leading-none text-[var(--color-y-ink)]">
                  {pendingDecisions}
                </span>
                <span className="text-[12px] text-[var(--color-ink-2)]">待我拍板</span>
                <span className="ml-auto text-[var(--color-ink-4)]">›</span>
              </button>
              <div className="h-px bg-[var(--color-line-soft)]" />
              <button
                type="button"
                onClick={() => actions.setView('L2')}
                className="flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-[var(--color-surface-2)]"
              >
                <span className="num text-[20px] font-semibold leading-none text-[var(--color-r-ink)]">
                  {blocked}
                </span>
                <span className="text-[12px] text-[var(--color-ink-2)]">动作受阻</span>
                <span className="ml-auto text-[var(--color-ink-4)]">›</span>
              </button>
            </CardBody>
          </Card>
        </div>
      </div>

      {/* 最核心事项 */}
      {oneBlock && (
        <Card>
          <CardHeader title="最核心事项" hint="L0 只讲一件事：现在最该被拍板的是什么" />
          <CardBody>
            <BlockView
              block={oneBlock}
              editable={canEdit}
              onChange={(b) => patchBlock(oneBlock.id, b)}
            />
          </CardBody>
        </Card>
      )}
    </div>
  );
}
