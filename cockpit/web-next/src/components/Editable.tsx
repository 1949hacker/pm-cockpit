import * as React from 'react';
import { cn } from '../lib/utils';

/* ============================================================
   可编辑文本：受控的 contenteditable
   · 只在编辑态可编辑
   · 失焦或按 Enter 时提交，中文输入法组合期不提交（isComposing）
   · 变化通过回调交给上层写进文档模型
   ============================================================ */
export function Editable({
  value,
  onChange,
  multiline,
  placeholder,
  className,
  disabled,
  as = 'div'
}: {
  value: string;
  onChange: (v: string) => void;
  multiline?: boolean;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  as?: 'div' | 'span';
}) {
  const ref = React.useRef<HTMLElement | null>(null);
  const composing = React.useRef(false);
  const lastValue = React.useRef(value);

  // 外部值变化时同步到 DOM（避免打断光标）
  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (value !== lastValue.current && el.textContent !== value) {
      el.textContent = value;
      lastValue.current = value;
    }
  }, [value]);

  const commit = () => {
    const el = ref.current;
    if (!el) return;
    const text = (el.innerText || '').replace(/\n$/, '');
    if (text === lastValue.current) return;
    lastValue.current = text;
    onChange(text);
  };

  const Tag = as as any;

  return (
    <Tag
      ref={(el: any) => {
        ref.current = el;
      }}
      className={cn(
        'editable',
        !disabled && 'cursor-text',
        disabled && 'cursor-default',
        className
      )}
      contentEditable={!disabled}
      suppressContentEditableWarning
      role={disabled ? undefined : 'textbox'}
      aria-multiline={multiline ? true : undefined}
      data-placeholder={placeholder}
      spellCheck={false}
      onInput={() => {
        if (composing.current) return;
        lastValue.current = ref.current?.innerText || '';
      }}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={(e: any) => {
        composing.current = false;
        commit();
      }}
      onBlur={commit}
      onKeyDown={(e: React.KeyboardEvent) => {
        if (!multiline && e.key === 'Enter') {
          e.preventDefault();
          (e.currentTarget as HTMLElement).blur();
        }
        if (multiline && e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
          e.preventDefault();
          (e.currentTarget as HTMLElement).blur();
        }
      }}
    >
      {value}
    </Tag>
  );
}
