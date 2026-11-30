'use client'

import { createContext, useContext } from 'react'

import type { ToolKind } from '@/core/tools/tool-kind'

export interface ToolRunTarget {
  recordId: string
  itemId: string
  toolKind: ToolKind
  onClose: () => void
}

/**
 * The record, output item, tool kind and close handler a panel footer reads runs for.
 */
export const ToolRunContext = createContext<ToolRunTarget | null>(null)

export function useToolRunTarget(): ToolRunTarget | null {
  return useContext(ToolRunContext)
}
