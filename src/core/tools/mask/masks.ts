import { isNil } from 'lodash-es'

import type { ToolBox, ToolPoint } from '../tool-inputs'

export const MASK_LIMIT = 8

export const MASK_COLORS = [
  'accent',
  'info',
  'teal',
  'violet',
  'indigo',
  'amber',
  'favorite',
  'danger',
] as const

export type MaskColor = (typeof MASK_COLORS)[number]

/**
 * Chip colors sampled from `globals.css`, used by the server guide render.
 */
export const MASK_COLOR_HEX = {
  accent: '#a8ff3e',
  info: '#5cc8ff',
  teal: '#2dd4bf',
  violet: '#8b5cf6',
  indigo: '#6366f1',
  amber: '#f5a524',
  favorite: '#ff005b',
  danger: '#e72930',
} satisfies Record<MaskColor, string>

export interface MaskPrompt {
  points: ToolPoint[]
  box?: ToolBox
}

export function maskHasContent(mask: Uint8Array | null): boolean {
  if (isNil(mask)) {
    return false
  }

  for (const value of mask) {
    if (value > 0) {
      return true
    }
  }

  return false
}

/**
 * Union of several masks, each pixel keeps the highest value.
 */
export function combineMasks(masks: Array<Uint8Array | null>, length: number): Uint8Array {
  const combined = new Uint8Array(length)

  for (const mask of masks) {
    if (isNil(mask)) {
      continue
    }

    for (const [index, value] of mask.entries()) {
      combined[index] = Math.max(combined[index] ?? 0, value)
    }
  }

  return combined
}

export function blankMask(width: number, height: number): Uint8Array {
  return new Uint8Array(width * height)
}
