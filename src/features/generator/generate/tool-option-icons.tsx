'use client'

import { Activity, Contrast, ImageUp, Layers, Scissors } from 'lucide-react'
import type { ReactNode } from 'react'

const CHOICE_ICONS: Record<string, ReactNode> = {
  scale: <ImageUp size={14} aria-hidden />,
  mode: <Activity size={14} aria-hidden />,
  edge: <Scissors size={14} aria-hidden />,
  detail: <Layers size={14} aria-hidden />,
  invert: <Contrast size={14} aria-hidden />,
}

/**
 * Leading icon for one tool choice spec, shared by the bar and panel chips.
 */
export function toolChoiceIcon(specId: string): ReactNode {
  if (Object.hasOwn(CHOICE_ICONS, specId)) {
    return CHOICE_ICONS[specId]
  }

  return null
}
