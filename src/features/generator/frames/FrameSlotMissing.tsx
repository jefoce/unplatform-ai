'use client'

import type { MouseEvent } from 'react'

interface FrameSlotMissingProps {
  label: string
  onPress: () => void
  onRemove: (event: MouseEvent<HTMLButtonElement>) => void
}

/**
 * Missing frame overlay with Relink and Remove actions over the slot trigger.
 */
export function FrameSlotMissing(props: FrameSlotMissingProps) {
  const { label } = props

  const handleRelink = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    props.onPress()
  }

  const handleRemove = (event: MouseEvent<HTMLButtonElement>): void => {
    event.stopPropagation()
    props.onRemove(event)
  }

  return (
    <span
      data-broken-overlay
      className="pointer-events-none absolute inset-0 z-10 flex flex-col items-center justify-center gap-1.5 bg-danger/15 px-2 text-center text-xs font-medium text-danger"
    >
      <span data-broken-title className="whitespace-nowrap">
        File missing
      </span>
      <span className="flex items-center justify-center gap-1">
        <button
          type="button"
          onClick={handleRelink}
          aria-label={`Relink ${label.toLowerCase()}`}
          className="pointer-events-auto relative z-20 rounded-chip bg-solid-overlay px-2 py-1 text-xxs/tight text-fg hover:bg-stage"
        >
          Relink
        </button>
        <button
          type="button"
          onClick={handleRemove}
          aria-label={`Remove ${label.toLowerCase()}`}
          className="pointer-events-auto relative z-20 rounded-chip bg-solid-overlay px-2 py-1 text-xxs/tight text-fg hover:bg-stage"
        >
          Remove
        </button>
      </span>
    </span>
  )
}
