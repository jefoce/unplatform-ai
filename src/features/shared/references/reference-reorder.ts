'use client'

import { createContext } from 'react'

export interface ReferenceReorder {
  order: string[]
  activeId: string | null
  start: (id: string) => void
  hover: (activeId: string, overId: string) => void
  drop: () => void
  cancel: () => void

  /**
   * Moves one reference by a signed step.
   * Returns its new index, -1 when not found.
   */
  moveBy: (id: string, delta: number) => number
}

export const ReferenceReorderContext = createContext<ReferenceReorder | null>(null)
