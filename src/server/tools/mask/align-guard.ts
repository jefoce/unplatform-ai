import 'server-only'

import { deltaE76, rgbToLab } from './color-lab'
import { dilateMask } from './dilate'
import { finalFeatherPx } from './final-feather'
import type { RgbaPixels } from './pixels'

/**
 * Mean Lab distance the mapped model may keep in the unchanged ring.
 * Measured on the seam fixtures: a good mapping stays well under it, a
 * one-axis shift or a reframe climbs far above it.
 */
export const ALIGN_MAX_RING_DELTA_E = 24

export const MASK_FRAMING_MESSAGE =
  "The model changed the framing, so the edit couldn't be placed. The full output is kept."

export class MaskAlignmentError extends Error {
  constructor() {
    super(MASK_FRAMING_MESSAGE)
    this.name = 'MaskAlignmentError'
  }
}

interface RingParams {
  source: RgbaPixels
  model: RgbaPixels
  area: Uint8Array
  width: number
  height: number
}

interface DeltaAtParams {
  source: RgbaPixels
  model: RgbaPixels
  index: number
}

function deltaEAt(params: DeltaAtParams): number {
  const { source, model, index } = params
  const offset = index * 4

  const sourceLab = rgbToLab([
    source.data[offset] ?? 0,
    source.data[offset + 1] ?? 0,
    source.data[offset + 2] ?? 0,
  ])

  const modelLab = rgbToLab([
    model.data[offset] ?? 0,
    model.data[offset + 1] ?? 0,
    model.data[offset + 2] ?? 0,
  ])

  return deltaE76(sourceLab, modelLab)
}

/**
 * Mean Lab distance in the unchanged ring 1 to 3 feather widths outside the
 * areas, the same ring the change region measures its noise floor on.
 */
export function ringDeltaE(params: RingParams): number {
  const { source, model, area, width, height } = params
  const featherPx = finalFeatherPx(width, height)

  const outer = dilateMask({
    mask: area,
    width,
    height,
    radius: Math.max(1, Math.round(featherPx * 3)),
  })

  const inner = dilateMask({
    mask: area,
    width,
    height,
    radius: Math.max(1, Math.round(featherPx)),
  })

  let total = 0
  let count = 0

  for (const [index, value] of outer.entries()) {
    if (value === 0 || (inner[index] ?? 0) !== 0) {
      continue
    }

    total += deltaEAt({ source, model, index })
    count += 1
  }

  if (count === 0) {
    return 0
  }

  return total / count
}

/**
 * Throws when the mapped model does not line up with the source outside the
 * areas, so a reframed result is never pasted.
 */
export function ensureAligned(params: RingParams): void {
  if (ringDeltaE(params) > ALIGN_MAX_RING_DELTA_E) {
    throw new MaskAlignmentError()
  }
}
