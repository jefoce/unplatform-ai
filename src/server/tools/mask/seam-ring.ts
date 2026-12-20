import 'server-only'

import { featherMask } from '@/core/tools/mask/mask-ops'

export interface SeamRingParams {
  mask: Uint8Array
  width: number
  height: number
  ringPx: number
}

interface MarkWindowParams {
  out: Uint8Array
  width: number
  height: number
  x: number
  y: number
  ringPx: number
}

export interface SeamFeatherParams {
  ring: Uint8Array
  width: number
  height: number
  featherPx: number
}

function markWindow(params: MarkWindowParams): void {
  const { out, width, height, x, y, ringPx } = params
  const radius = Math.max(0, ringPx - 1)
  const left = Math.max(0, x - radius)
  const right = Math.min(width - 1, x + radius)
  const top = Math.max(0, y - radius)
  const bottom = Math.min(height - 1, y + radius)

  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) {
      out[row * width + column] = 255
    }
  }
}

/**
 * Hard mask of the pixels within `ringPx` of the mask edge, on both sides.
 * Empty when the mask has no edge inside the image.
 */
export function seamRingMask(params: SeamRingParams): Uint8Array {
  const { mask, width, height, ringPx } = params
  const out = new Uint8Array(width * height)

  const isInside = (index: number): boolean => {
    return (mask[index] ?? 0) > 0
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x
      const isPixelInside = isInside(index)

      if (x + 1 < width && isInside(index + 1) !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x: x + 1, y, ringPx })
      }

      if (y + 1 < height && isInside(index + width) !== isPixelInside) {
        markWindow({ out, width, height, x, y, ringPx })
        markWindow({ out, width, height, x, y: y + 1, ringPx })
      }
    }
  }

  return out
}

/**
 * Feathered alpha for the repaired ring, zero outside the ring so pixels
 * past it stay unchanged.
 */
export function seamFeatherAlpha(params: SeamFeatherParams): Uint8Array {
  const { ring, width, height, featherPx } = params
  const alpha = featherMask({ mask: ring, width, height, px: featherPx })

  for (let index = 0; index < alpha.length; index += 1) {
    if ((ring[index] ?? 0) === 0) {
      alpha[index] = 0
    }
  }

  return alpha
}
