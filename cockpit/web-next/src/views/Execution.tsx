import * as React from 'react';
import { Badge, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { BlockView } from '../components/Blocks';
import { useApp } from '../lib/store';
import type { Block } from '../lib/types';

/* ============================================================
   L2 执行 —— 我的动作清单 + 风险台账 + 关键节点
   ============================================================ */
export function Execution() {
  const { doc, actions, editing, role } = useApp();
  if (!doc) return null;
  const l2 = doc.tiers.find((t) => t.level === 'L2');
  if (!l2) return <Empty title="L2 层暂无内容" />;

  const patchBlock = (id: string, next: Block) => {
    actions.patch((d) => ({
      ...d,
      tiers: d.tiers.map((t) => ({
        ...t,
        blocks: t.blocks.map((b) => (b.id === id ? next : b))
      }))
    }));
  };

  return (
    <div className="space-y-3.5">
      {l2.blocks.map((b) => {
        if (b.type === 'table') {
          const blocked = b.rows.filter((r) => r.status === 'a').length;
          return (
            <Card key={b.id}>
              <CardHeader
                title={b.title || '表格'}
                hint={b.hint}
                right={
                  <div className="flex items-center gap-1.5">
                    {blocked > 0 ? <Badge tone="r">受阻 {blocked}</Badge> : null}
                    <Badge tone="neutral">{b.rows.length} 项</Badge>
                  </div>
                }
              />
              <CardBody className="p-0">
                <BlockView
                  block={b}
                  editable={editing && role === 'admin'}
                  onChange={(nb) => patchBlock(b.id, nb)}
                />
              </CardBody>
            </Card>
          );
        }
        return (
          <Card key={b.id}>
            <CardBody>
              <BlockView
                block={b}
                editable={editing && role === 'admin'}
                onChange={(nb) => patchBlock(b.id, nb)}
              />
            </CardBody>
          </Card>
        );
      })}
    </div>
  );
}
