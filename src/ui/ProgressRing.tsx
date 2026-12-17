import { clamp, isNil } from 'lodash-es'

import { cn } from '@/lib/cn'

export type ProgressTone = 'accent' | 'gray' | 'danger'

export interface ProgressRingProps {
  value: number | null
  size: number
  tone?: ProgressTone
  label?: string
}

const ARC_CLASSES = {
  accent: 'stroke-(--status-active)',
  gray: 'stroke-(--status-waiting)',
  danger: 'stroke-(--color-warn)',
} satisfies Record<ProgressTone, string>

const RADIUS = 44
const STROKE = 7

/**
 * Thin circular progress ring.
 * A null value draws a spinning arc instead of a fixed arc.
 */
export function ProgressRing(props: ProgressRingProps) {
  const { value, size, tone = 'accent', label } = props
  const name = label ?? 'Progress'
  let percent: number | null = null

  if (!isNil(value)) {
    percent = Math.round(clamp(value, 0, 100))
  }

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
