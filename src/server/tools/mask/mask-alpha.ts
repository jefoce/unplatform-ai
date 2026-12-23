import 'server-only'

import { readMaskRaw } from './pixels'

export interface CompositeMask {
  png: Buffer
}

interface HardAlphaParams {
  masks: readonly CompositeMask[]
  width: number
  height: number
}

/**
 * Union alpha of every mask, one byte per pixel.
 */
export function unionAlpha(masks: readonly Uint8Array[]): Uint8Array {
  const first = masks[0] ?? new Uint8Array(0)
  const out = new Uint8Array(first.length)

  for (const mask of masks) {
    for (const [index, value] of mask.entries()) {
      out[index] = Math.max(out[index] ?? 0, value)
    }
  }

  return out
}

/**
 * Hard one-byte alpha of every mask, before any feather.
 */
export async function hardAlpha(params: HardAlphaParams): Promise<Uint8Array> {
  const { masks, width, height } = params

  const raws = await Promise.all(
    masks.map((mask) => {
      return readMaskRaw({ png: mask.png, width, height })
    }),
  )

  return unionAlpha(raws)
}
