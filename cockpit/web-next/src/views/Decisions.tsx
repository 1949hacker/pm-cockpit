import * as React from 'react';
import { Badge, Card, CardBody, CardHeader, Empty } from '../lib/ui';
import { BlockView } from '../components/Blocks';
import { useApp } from '../lib/store';
import type { Block } from '../lib/types';

/* ============================================================
   L1 决策 —— 直属领导拍板 + 协同方对照 + 进展看板
   ============================================================ */
export function Decisions() {
  const { doc, actions, editing, role } = useApp();
  if (!doc) return null;
  const l1 = doc.tiers.find((t) => t.level === 'L1');
  if (!l1) return <Empty title="L1 层暂无内容" />;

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
      {l1.blocks.map((b) => {
        if (b.type === 'table') {
          return (
            <Card key={b.id}>
              <CardHeader
                title={b.title || '表格'}
                hint={b.hint}
                right={
                  <Badge tone="neutral">
                    {b.rows.length} 项
                  </Badge>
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
        if (b.type === 'kanban') {
          return (
            <Card key={b.id}>
              <CardHeader
                title={b.title || '进展看板'}
                hint={b.hint}
                right={
                  <Badge tone="neutral">
                    {b.cards.length} 张卡
                  </Badge>
                }
              />
              <CardBody>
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
