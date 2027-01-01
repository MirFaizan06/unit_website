import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

const tones = {
  error: 'border-destructive/40 bg-destructive/5 text-destructive',
  success: 'border-success/30 bg-success-soft text-success',
  warning: 'border-brand bg-warning-soft text-warning',
};

type NoticeProps = { tone: keyof typeof tones; children: ReactNode; className?: string };

export function Notice({ tone, children, className }: NoticeProps) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={cn('rounded-xl border px-4 py-3 text-sm', tones[tone], className)}
    >
      {children}
    </div>
  );
}
