'use client'

import { cn } from '@/lib/cn'

interface ProgressBarProps {
  value: number
  label: string
  className?: string
}

export function ProgressBar(props: ProgressBarProps) {
  const { value, label, className } = props
  const percent = Math.min(100, Math.max(0, Math.round(value * 100)))

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-surface-2', className)}
    >
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-150"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}
