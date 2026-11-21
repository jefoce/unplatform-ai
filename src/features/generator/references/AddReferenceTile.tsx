'use client'

import { Plus } from 'lucide-react'

interface AddReferenceTileProps {
  onPick: () => void
}

/** Grid cell for adding more references. */
export function AddReferenceTile(props: AddReferenceTileProps) {
  return (
    <button
      type="button"
      onClick={props.onPick}
      aria-label="Add references"
      className="flex aspect-square items-center justify-center rounded-xl glass-control text-fg-2 hover:bg-hover-strong"
    >
      <Plus size={18} />
    </button>
  )
}
