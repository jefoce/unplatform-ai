'use client'

import { createContext } from 'react'

export interface ReferenceReorder {
  order: string[]
  activeId: string | null
  start: (id: string) => void
  hover: (activeId: string, overId: string) => void
  drop: () => void
  cancel: () => void
}

export const ReferenceReorderContext = createContext<ReferenceReorder | null>(null)
