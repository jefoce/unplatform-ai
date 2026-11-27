'use client'

import { forwardRef } from 'react'

import { cn } from '@/lib/cn'
import { ProgressRing } from '@/ui/ProgressRing'

interface JobsTriggerProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  count: number
  hasActive: boolean
}

/**
 * Square glass jobs button with the count inside a ring.
 * Returns nothing when there is no job to show.
 */
export const JobsTrigger = forwardRef<HTMLButtonElement, JobsTriggerProps>(
  function JobsTrigger(props, ref) {
    const { count, hasActive, className, type = 'button', ...rest } = props

    if (count <= 0) {
      return null
    }

    let countLabel = String(count)

    if (count > 99) {
      countLabel = '99+'
    }

    const ringValue = hasActive ? null : 100
    const ringTone = hasActive ? 'accent' : 'gray'

    return (
      <button
        ref={ref}
        type={type}
        {...rest}
        data-jobs-trigger=""
        aria-label={`${String(count)} jobs`}
        className={cn(
          'relative inline-flex size-(--control-md) shrink-0 items-center justify-center rounded-control glass-control text-fg transition hover:bg-surface-2',
          className,
        )}
      >
        <ProgressRing value={ringValue} size={26} tone={ringTone} label="Jobs" />
        <span
          aria-hidden
          className="absolute inset-0 flex items-center justify-center text-xxs font-semibold tabular-nums"
        >
          {countLabel}
        </span>
      </button>
    )
  },
)
