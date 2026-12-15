import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/* ---------- 中文排版：数字与日期用等宽，避免跳动 ---------- */
export const tnum = 'tabular-nums';
