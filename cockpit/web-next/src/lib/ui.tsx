import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { X } from 'lucide-react';
import { cn } from './utils';

/* ============================================================
   UI 原语 —— 参照 shadcn/ui 的做法：
   组件源码直接放进项目，可任意改造，不受黑盒依赖限制。
   ============================================================ */

const btnVariants = cva(
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md ' +
  'font-medium transition-[background,color,box-shadow,border-color] duration-100 ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-brand-line)] ' +
  'disabled:pointer-events-none disabled:opacity-40',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--color-brand)] text-white shadow-xs hover:bg-[var(--color-brand-ink)]',
        default:
          'bg-[var(--color-surface)] text-[var(--color-ink-2)] border border-[var(--color-line)] ' +
          'shadow-xs hover:bg-[var(--color-surface-2)] hover:border-[var(--color-line-strong)]',
        ghost:
          'text-[var(--color-ink-3)] hover:bg-[var(--color-surface-2)] hover:text-[var(--color-ink)]',
        subtle:
          'bg-[var(--color-line-soft)] text-[var(--color-ink-2)] hover:bg-[var(--color-line)]',
        danger:
          'bg-[var(--color-r-soft)] text-[var(--color-r-ink)] border border-[var(--color-r-soft)] ' +
          'hover:bg-[#fbe0de]',
        link: 'text-[var(--color-brand)] hover:underline underline-offset-2'
      },
      size: {
        xs: 'h-6 px-2 text-[11.5px]',
        sm: 'h-7 px-2.5 text-[12px]',
        md: 'h-8 px-3 text-[13px]',
        lg: 'h-9 px-4 text-[13.5px]',
        icon: 'h-7 w-7 p-0'
      }
    },
    defaultVariants: { variant: 'default', size: 'md' }
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof btnVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp className={cn(btnVariants({ variant, size }), className)} ref={ref} {...props} />
    );
  }
);
Button.displayName = 'Button';

/* ---------- 输入 ---------- */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      className={cn(
        'h-8 w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5',
        'text-[13px] text-[var(--color-ink)] placeholder:text-[var(--color-ink-4)]',
        'transition-[border-color,box-shadow] focus:outline-none focus:border-[var(--color-brand)]',
        'focus:ring-2 focus:ring-[var(--color-brand-line)] disabled:opacity-50',
        className
      )}
      {...props}
    />
  )
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2',
      'text-[13px] leading-relaxed text-[var(--color-ink)] placeholder:text-[var(--color-ink-4)]',
      'transition-[border-color,box-shadow] focus:outline-none focus:border-[var(--color-brand)]',
      'focus:ring-2 focus:ring-[var(--color-brand-line)] resize-y min-h-[80px]',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'h-7 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] px-1.5',
      'text-[12px] text-[var(--color-ink-2)] focus:outline-none',
      'focus:border-[var(--color-brand)] focus:ring-2 focus:ring-[var(--color-brand-line)]',
      className
    )}
    {...props}
  />
));
Select.displayName = 'Select';

/* ---------- 卡片 ---------- */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('panel', className)} {...props} />;
}

export function CardHeader({
  className,
  title,
  hint,
  right,
  ...props
}: Omit<React.HTMLAttributes<HTMLDivElement>, 'title'> & {
  title: React.ReactNode;
  hint?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 border-b border-[var(--color-line)] px-4 py-2.5',
        className
      )}
      {...props}
    >
      <div className="min-w-0">
        <div className="truncate text-[13px] font-semibold text-[var(--color-ink)]">{title}</div>
        {hint ? (
          <div className="mt-0.5 truncate text-[11.5px] text-[var(--color-ink-4)]">{hint}</div>
        ) : null}
      </div>
      {right ? <div className="ml-auto flex shrink-0 items-center gap-1.5">{right}</div> : null}
    </div>
  );
}

export function CardBody({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-4', className)} {...props} />;
}

/* ---------- 徽标 ---------- */
export type Tone = 'g' | 'b' | 'y' | 'r' | 'a' | 'n' | 'p' | 'o' | 'neutral';

const toneMap: Record<Tone, { bg: string; fg: string }> = {
  g: { bg: 'var(--color-g-soft)', fg: 'var(--color-g-ink)' },
  b: { bg: 'var(--color-b-soft)', fg: 'var(--color-b-ink)' },
  y: { bg: 'var(--color-y-soft)', fg: 'var(--color-y-ink)' },
  r: { bg: 'var(--color-r-soft)', fg: 'var(--color-r-ink)' },
  a: { bg: 'var(--color-y-soft)', fg: 'var(--color-y-ink)' },
  n: { bg: 'var(--color-line-soft)', fg: 'var(--color-ink-3)' },
  p: { bg: '#f1ecfd', fg: '#6b3fc4' },
  o: { bg: '#e6f6f9', fg: '#0e7490' },
  neutral: { bg: 'var(--color-line-soft)', fg: 'var(--color-ink-3)' }
};

export function Badge({
  tone = 'neutral',
  dot,
  children,
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone; dot?: boolean }) {
  const t = toneMap[tone];
  return (
    <span
      className={cn('badge', className)}
      style={{ background: t.bg, color: t.fg }}
      {...props}
    >
      {dot ? <span className="dot" style={{ background: t.fg }} /> : null}
      {children}
    </span>
  );
}

/* ---------- 弹窗 ---------- */
export function Dialog({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  width = 560
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  width?: number;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-[10000] flex items-center justify-center p-6 animate-fade"
      style={{ background: 'var(--color-overlay)' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[86vh] w-full flex-col overflow-hidden rounded-xl bg-[var(--color-surface)] shadow-[var(--shadow-pop)] animate-slide-up"
        style={{ maxWidth: width }}
      >
        <div className="flex items-start gap-3 border-b border-[var(--color-line)] px-5 py-3.5">
          <div className="min-w-0 flex-1">
            <div className="text-[14px] font-semibold text-[var(--color-ink)]">{title}</div>
            {description ? (
              <div className="mt-1 text-[12px] leading-relaxed text-[var(--color-ink-4)]">
                {description}
              </div>
            ) : null}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="关闭">
            <X size={15} />
          </Button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex justify-end gap-2 border-t border-[var(--color-line)] bg-[var(--color-surface-2)] px-5 py-3">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

/* ---------- 表单块 ---------- */
export function Field({
  label,
  hint,
  children,
  className
}: {
  label?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('mb-3.5 last:mb-0', className)}>
      {label ? (
        <div className="mb-1 text-[12px] font-medium text-[var(--color-ink-2)]">{label}</div>
      ) : null}
      {hint ? (
        <div className="mb-1.5 text-[11.5px] leading-relaxed text-[var(--color-ink-4)]">{hint}</div>
      ) : null}
      {children}
    </div>
  );
}

/* ---------- 复选框 ---------- */
export function Check({
  checked,
  onChange,
  label,
  disabled,
  className
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: React.ReactNode;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <label
      className={cn(
        'inline-flex select-none items-center gap-2 text-[12.5px]',
        disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer',
        className
      )}
    >
      <span
        role="checkbox"
        aria-checked={checked}
        tabIndex={disabled ? -1 : 0}
        onClick={(e) => {
          if (disabled) return;
          e.preventDefault();
          onChange(!checked);
        }}
        onKeyDown={(e) => {
          if (disabled) return;
          if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            onChange(!checked);
          }
        }}
        className={cn(
          'flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition-colors',
          checked
            ? 'border-[var(--color-brand)] bg-[var(--color-brand)]'
            : 'border-[var(--color-line-strong)] bg-[var(--color-surface)]'
        )}
      >
        {checked ? (
          <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
            <path
              d="M2 5.2 4 7.2 8 3"
              stroke="white"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        ) : null}
      </span>
      <span className="text-[var(--color-ink-2)]">{label}</span>
    </label>
  );
}

/* ---------- 滑块 ---------- */
export function Slider({
  value,
  onChange,
  min = 5,
  max = 100,
  className
}: {
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  className?: string;
}) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <input
      type="range"
      min={min}
      max={max}
      value={value}
      onChange={(e) => onChange(+e.target.value)}
      className={cn(
        'h-1 w-full cursor-pointer appearance-none rounded-full outline-none',
        '[&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5',
        '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full',
        '[&::-webkit-slider-thumb]:border-2 [&::-webkit-slider-thumb]:border-[var(--color-brand)]',
        '[&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-[var(--shadow-sm)]',
        '[&::-moz-range-thumb]:h-3.5 [&::-moz-range-thumb]:w-3.5',
        '[&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:border-2',
        '[&::-moz-range-thumb]:border-[var(--color-brand)] [&::-moz-range-thumb]:bg-white',
        className
      )}
      style={{
        background: 'linear-gradient(to right, var(--color-brand) 0%, var(--color-brand) ' +
          pct + '%, var(--color-line) ' + pct + '%, var(--color-line) 100%)'
      }}
    />
  );
}

/* ---------- 空状态 ---------- */
export function Empty({
  title,
  hint,
  action
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      <div className="text-[13px] font-medium text-[var(--color-ink-2)]">{title}</div>
      {hint ? (
        <div className="max-w-[380px] text-[12px] leading-relaxed text-[var(--color-ink-4)]">
          {hint}
        </div>
      ) : null}
      {action ? <div className="mt-1.5">{action}</div> : null}
    </div>
  );
}
