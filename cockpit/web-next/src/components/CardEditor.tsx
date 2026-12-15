import * as React from 'react';
import { Button, Dialog, Field, Input, Textarea } from '../lib/ui';
import { Editable } from './Editable';
import { CARD_FIELDS, NODE_STATUS } from '../lib/fields';
import type { Card } from '../lib/types';

/* ============================================================
   卡片详情 —— 一张卡片的全部字段
   看板卡上放不下 9 个字段，展开编辑才是正经做法：
   一次看清「谁做、为什么做、卡在哪、做到什么算完」。
   ============================================================ */

export function CardEditor({
  card,
  open,
  onClose,
  onChange,
  onDelete
}: {
  card: Card | null;
  open: boolean;
  onClose: () => void;
  onChange: (next: Partial<Card>) => void;
  onDelete: () => void;
}) {
  const [confirmDel, setConfirmDel] = React.useState(false);

  React.useEffect(() => {
    if (open) setConfirmDel(false);
  }, [open]);

  if (!card) return null;

  const setField = (k: string, v: string) =>
    onChange({ fields: { ...card.fields, [k]: v } });

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={card.title || '卡片详情'}
      description="改完点保存生效 · 也可随时拖动看板卡片调整状态与顺序"
      width={620}
      footer={
        <>
          {confirmDel ? (
            <Button variant="danger" size="md" onClick={onDelete}>
              确认删除这张卡片
            </Button>
          ) : (
            <Button variant="ghost" size="md" onClick={() => setConfirmDel(true)}>
              删除卡片
            </Button>
          )}
          <div className="flex-1" />
          <Button variant="primary" size="md" onClick={onClose}>
            完成
          </Button>
        </>
      }
    >
      {/* 标题 */}
      <Field label="标题">
        <Input
          value={card.title}
          onChange={(e) => onChange({ title: e.target.value })}
          placeholder="一句话说清要做什么"
        />
      </Field>

      {/* 状态 + 时点 */}
      <div className="mb-3.5 grid grid-cols-2 gap-3">
        <Field label="状态">
          <select
            value={card.node?.st || 'n'}
            onChange={(e) => onChange({ node: { ...card.node, st: e.target.value } })}
            className="h-8 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2 text-[13px]"
          >
            {NODE_STATUS.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </select>
        </Field>
        <Field label="时点" hint="截止日期或约定节点">
          <Input
            value={card.node?.d || ''}
            onChange={(e) => onChange({ node: { ...card.node, d: e.target.value } })}
            placeholder="例：2026-03-15"
          />
        </Field>
      </div>

      {/* 九个字段 */}
      <div className="space-y-3 border-t border-[var(--color-line-soft)] pt-3.5">
        {CARD_FIELDS.map(([key, label]) => (
          <Field key={key} label={label}>
            <Textarea
              value={card.fields?.[key] || ''}
              onChange={(e) => setField(key, e.target.value)}
              placeholder={
                key === 'own'
                  ? '谁负责'
                  : key === 'std'
                  ? '做到什么程度算完成（可验收）'
                  : key === 'blk'
                  ? '现在卡在哪'
                  : ''
              }
              style={{ minHeight: key === 'own' || key === 'src' ? '38px' : '64px' }}
            />
          </Field>
        ))}
      </div>
    </Dialog>
  );
}
