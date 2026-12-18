'use client'

import { AlertTriangle } from 'lucide-react'
import type { MouseEvent } from 'react'

interface FrameSlotMissingProps {
  label: string
  onPress: () => void
}

/**
 * Missing frame overlay with a Relink action over the slot trigger.
 */
export function FrameSlotMissing(props: FrameSlotMissingProps) {
  const { label } = props

  const handleRelink = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    props.onPress()
  }

  return (
    <span className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1 bg-danger/15 text-xs font-medium text-danger">
      <AlertTriangle size={20} aria-hidden />
      File missing
      <button
        type="button"
        onClick={handleRelink}
        aria-label={`Relink ${label.toLowerCase()}`}
        className="pointer-events-auto relative z-20 rounded-chip bg-solid-overlay px-2 py-0.5 text-3xs/tight text-fg hover:bg-stage"
      >
        Relink
      </button>
    </span>
  )
}
