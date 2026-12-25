'use client'

import { Diamond } from 'lucide-react'

import { cn } from '@/lib/cn'

export interface PointState {
  onToggle: () => void

  /** The setting changes over time. */
  isAnimated: boolean

  /** There is a point right at the playhead. */
  isHere: boolean
}

interface PointButtonProps extends PointState {
  label: string
}

/** Adds a point for one setting at the playhead, or removes the one that is there. */
export function PointButton(props: PointButtonProps) {
  const { label, isAnimated, isHere } = props
  const action = isHere ? 'Remove the point' : 'Add a point here'

  return (
    <button
      type="button"
      data-point-button={label}
      aria-label={`${label}: ${action}`}
      aria-pressed={isHere}
      title={action}
      onClick={props.onToggle}
      className={cn(
        'flex size-6 shrink-0 items-center justify-center rounded-chip text-fg-3 ui-press hover:bg-hover-strong hover:text-fg focus-visible:bg-hover-strong',
        isAnimated && 'text-accent hover:text-accent',
      )}
    >
      <Diamond size={11} className={cn(isHere && 'fill-current')} aria-hidden />
    </button>
  )
}
