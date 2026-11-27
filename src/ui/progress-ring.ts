import type { ReactNode } from 'react'

export interface ProgressRingProps {
  value: number | null
  size: number
  tone?: 'accent' | 'gray' | 'danger'
  label?: string
}

/**
 * Round progress indicator. Shows an indeterminate arc when value is null.
 * The jobs group implements it.
 */
export function ProgressRing(_props: ProgressRingProps): ReactNode {
  throw new Error('TODO: round 8b ProgressRing')
}
