import sharp from 'sharp'

import type { MaskCompositeReport } from '@/core/mask/composite-report'
import type { CleanUpExecutor } from '@/server/tools/clean-up/engine'
import { deltaE76, type Lab, rgbToLab } from '@/server/tools/mask/color-lab'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { seamRingMask } from '@/server/tools/mask/seam-ring'

import {
  contextFillExecutor,
  SEAM_FEATHER_PX,
  SEAM_SIZE,
  type SeamRepairFixture,
} from './mask-seam-repair-fixture'

export interface SeamCompositeSnapshot {
  raw: Buffer
  pixels: RgbaPixels
  report: MaskCompositeReport
}

export function countingSeamExecutor(counter: { calls: number }): CleanUpExecutor {
  return {
    run: (input, signal) => {
      counter.calls += 1

      return contextFillExecutor.run(input, signal)
    },
  }
}

export async function compositeSeamFixture(
  fixture: SeamRepairFixture,
  executor?: CleanUpExecutor,
): Promise<SeamCompositeSnapshot> {
  let report: MaskCompositeReport | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: SEAM_FEATHER_PX,
    isGuide: false,
    seamExecutor: executor,
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  const raw = Buffer.from(await sharp(png).ensureAlpha().raw().toBuffer())

  if (report === null) {
    throw new Error('mask composite report was not emitted')
  }

  return { raw, pixels: { data: raw, width: SEAM_SIZE, height: SEAM_SIZE }, report }
}

export interface SeamRingInspection {
  insideCount: number
  isEveryCellNearEdge: boolean
}

function hasOppositeMembershipNearby(params: { mask: Uint8Array; x: number; y: number }): boolean {
  const { mask, x, y } = params
  const isInsideMask = (mask[y * SEAM_SIZE + x] ?? 0) > 0

  for (let dy = -MASK_RING; dy <= MASK_RING; dy += 1) {
    for (let dx = -MASK_RING; dx <= MASK_RING; dx += 1) {
      const nx = x + dx
      const ny = y + dy

      if (nx < 0 || ny < 0 || nx >= SEAM_SIZE || ny >= SEAM_SIZE) {
        continue
      }

      if ((mask[ny * SEAM_SIZE + nx] ?? 0) > 0 !== isInsideMask) {
        return true
      }
    }
  }

  return false
}

const MASK_RING = 3

export function inspectSeamRing(mask: Uint8Array): SeamRingInspection {
  const ring = seamRingMask({
    mask,
    width: SEAM_SIZE,
    height: SEAM_SIZE,
    ringPx: MASK_RING,
  })

  let insideCount = 0
  let isEveryCellNearEdge = true

  for (let y = 0; y < SEAM_SIZE; y += 1) {
    for (let x = 0; x < SEAM_SIZE; x += 1) {
      const index = y * SEAM_SIZE + x

      if ((ring[index] ?? 0) === 0) {
        continue
      }

      if ((mask[index] ?? 0) > 0) {
        insideCount += 1
      }

      if (!hasOppositeMembershipNearby({ mask, x, y })) {
        isEveryCellNearEdge = false
      }
    }
  }

  return { insideCount, isEveryCellNearEdge }
}

export interface SeamEdgeParams {
  composite: RgbaPixels
  source: RgbaPixels
  mask: Uint8Array
}

function labAt(pixels: RgbaPixels, index: number): Lab {
  const offset = index * 4

  return rgbToLab([
    pixels.data[offset] ?? 0,
    pixels.data[offset + 1] ?? 0,
    pixels.data[offset + 2] ?? 0,
  ])
}

function isMaskEdgePixel(mask: Uint8Array, index: number): boolean {
  if ((mask[index] ?? 0) === 0) {
    return false
  }

  return [index - 1, index + 1, index - SEAM_SIZE, index + SEAM_SIZE].some((neighbor) => {
    return (mask[neighbor] ?? 0) === 0
  })
}

/**
 * Mean Lab difference between composite and source just inside the mask edge.
 */
export function edgeColourDeltaE(params: SeamEdgeParams): number {
  const { composite, source, mask } = params
  let total = 0
  let count = 0

  for (let y = 1; y < SEAM_SIZE - 1; y += 1) {
    for (let x = 1; x < SEAM_SIZE - 1; x += 1) {
      const index = y * SEAM_SIZE + x

      if (!isMaskEdgePixel(mask, index)) {
        continue
      }

      total += deltaE76(labAt(composite, index), labAt(source, index))
      count += 1
    }
  }

  if (count === 0) {
    return 0
  }

  return total / count
}
