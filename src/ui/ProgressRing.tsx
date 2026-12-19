import { clamp, isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

export type ProgressTone = 'accent' | 'gray' | 'danger'
export type ProgressRingVariant = 'default' | 'upload'

export interface ProgressRingProps {
  value: number | null
  size: number
  tone?: ProgressTone
  label?: string
  variant?: ProgressRingVariant
}

const ARC_CLASSES = {
  accent: 'stroke-(--status-active)',
  gray: 'stroke-(--status-waiting)',
  danger: 'stroke-(--color-warn)',
} satisfies Record<ProgressTone, string>

const RADIUS = 44
const STROKE = 7

/**
 * Circular progress ring.
 * A null value draws a spinning arc instead of a fixed arc.
 */
export function ProgressRing(props: ProgressRingProps) {
  const { value, size, tone = 'accent', label, variant = 'default' } = props
  let percent: number | null = null

  if (!isNil(value)) {
    percent = Math.round(clamp(value, 0, 100))
  }

  if (variant === 'upload') {
    const uploadPercent = percent ?? 0

    return (
      <span
        className="relative flex items-center justify-center"
        style={{ width: size, height: size }}
      >
        <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            strokeWidth="3"
            className="stroke-line-strong"
          />
          <circle
            cx="18"
            cy="18"
            r="15"
            fill="none"
            strokeWidth="3"
            strokeLinecap="round"
            pathLength={100}
            strokeDasharray={`${uploadPercent} 100`}
            className="stroke-accent transition-[stroke-dasharray]"
          />
        </svg>
        <span className="text-xxs font-medium text-fg tabular-nums">{uploadPercent}%</span>
      </span>
    )
  }

  const name = label ?? 'Progress'
  let ariaLabel = `${name} in progress`
  let dash = '22 78'
  let ringClass = 'animate-spin'

  if (!isNil(percent)) {
    ariaLabel = `${name} ${String(percent)}%`
    dash = `${String(percent)} 100`
    ringClass = '-rotate-90'
  }

  return (
    <svg
      role="img"
      aria-label={ariaLabel}
      width={size}
      height={size}
      viewBox="0 0 100 100"
      className={cn('shrink-0', ringClass)}
    >
      <circle
        cx="50"
        cy="50"
        r={RADIUS}
        fill="none"
        strokeWidth={STROKE}
        className="stroke-(--color-line-strong)"
      />
      <circle
        cx="50"
        cy="50"
        r={RADIUS}
        fill="none"
        strokeWidth={STROKE}
        strokeLinecap="round"
        pathLength={100}
        strokeDasharray={dash}
        className={cn('transition-[stroke-dasharray] duration-300', ARC_CLASSES[tone])}
      />
    </svg>
  )
}
