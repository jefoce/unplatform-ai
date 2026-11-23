'use client'

import { Plus } from 'lucide-react'

interface MaskAddTileProps {
  onClick: () => void
}

/**
 * Empty quad tile that adds a new mask region.
 */
export function MaskAddTile(props: MaskAddTileProps) {
  return (
    <button
      type="button"
      aria-label="Add mask"
      onClick={props.onClick}
      className="flex h-16 min-w-0 items-center justify-center rounded-lg border border-line-strong text-fg-2 hover:bg-fg/5"
    >
      <Plus size={14} aria-hidden />
    </button>
  )
}
