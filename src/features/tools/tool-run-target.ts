'use client'

import { createContext, useContext } from 'react'

export interface ToolRunTarget {
  recordId: string
  itemId: string
  onClose: () => void
}

/**
 * The record, output item and close handler a tool panel footer reads runs for.
 */
export const ToolRunContext = createContext<ToolRunTarget | null>(null)

export function useToolRunTarget(): ToolRunTarget | null {
  return useContext(ToolRunContext)
}
