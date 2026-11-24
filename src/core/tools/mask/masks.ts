import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '../../mask/areas'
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

export interface MaskBoundsParams {
  mask: Uint8Array | null
  width: number
  height: number
}

/**
 * Fractional rect around the painted pixels. An empty mask covers the frame,
 * so its prompt line still carries a position.
 */
export function maskBounds(params: MaskBoundsParams): MaskAreaRect | null {
  const { mask, width, height } = params

  if (isNil(mask) || width <= 0 || height <= 0) {
    return null
  }

  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) === 0) {
        continue
      }

      minX = Math.min(minX, x)
      minY = Math.min(minY, y)
      maxX = Math.max(maxX, x)
      maxY = Math.max(maxY, y)
    }
  }

  if (maxX < 0) {
    return { x: 0, y: 0, w: 1, h: 1 }
  }

  return {
    x: minX / width,
    y: minY / height,
    w: (maxX - minX + 1) / width,
    h: (maxY - minY + 1) / height,
  }
}
