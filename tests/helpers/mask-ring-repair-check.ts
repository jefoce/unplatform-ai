import sharp from 'sharp'

import { MASK_RING_REPAIR } from '@/core/constants'
import type { MaskCompositeReport } from '@/core/mask/composite-report'
import type { CleanUpExecutor } from '@/server/tools/clean-up/engine'
import { compositeMaskResult } from '@/server/tools/mask/composite'
import { dilateMask } from '@/server/tools/mask/dilate'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { seamRingMask } from '@/server/tools/mask/ring-repair'

import {
  flatRingExecutor,
  RING_FEATHER_PX,
  RING_MASK,
  RING_SIZE,
  type RingRepairFixture,
} from './mask-ring-repair-fixture'

export interface RingCompositeSnapshot {
  raw: Buffer
  pixels: RgbaPixels
  report: MaskCompositeReport
  alpha: Uint8Array
}

export function countingRingExecutor(counter: { calls: number }): CleanUpExecutor {
  return {
    run: (input, signal) => {
      counter.calls += 1

      return flatRingExecutor.run(input, signal)
    },
  }
}

interface ChangedOutsideHaloParams {
  ring: Uint8Array
  before: Buffer
  after: Buffer
}

export function countChangedOutsideHalo(params: ChangedOutsideHaloParams): number {
  const { ring, before, after } = params

  const halo = dilateMask({
    mask: ring,
    width: RING_SIZE,
    height: RING_SIZE,
    radius: MASK_RING_REPAIR.featherPx,
  })

  let changed = 0

  for (const [index, value] of halo.entries()) {
    if ((value ?? 0) > 0) {
      continue
    }

    const offset = index * 4

    if (!after.subarray(offset, offset + 4).equals(before.subarray(offset, offset + 4))) {
      changed += 1
    }
  }

  return changed
}

interface CompositeRingFixtureParams {
  fixture: RingRepairFixture
  executor?: CleanUpExecutor
  blending?: 'simple' | 'natural'
}

export async function compositeRingFixture(
  params: CompositeRingFixtureParams,
): Promise<RingCompositeSnapshot> {
  const { fixture, executor, blending } = params
  let report: MaskCompositeReport | null = null
  let alpha: Uint8Array | null = null

  const png = await compositeMaskResult({
    sourceFile: fixture.sourceFile,
    result: fixture.modelPng,
    masks: [{ png: fixture.maskPng }],
    featherPx: RING_FEATHER_PX,
    isGuide: true,
    blending,
    ringRepairExecutor: executor,
    onMaskDebug: (debug) => {
      alpha = debug.alpha
    },
    onMaskReport: (snapshot) => {
      report = snapshot
    },
  })

  const raw = Buffer.from(await sharp(png).ensureAlpha().raw().toBuffer())

  if (report === null || alpha === null) {
    throw new Error('mask composite report was not emitted')
  }

  return { raw, pixels: { data: raw, width: RING_SIZE, height: RING_SIZE }, report, alpha }
}

export interface RingInspection {
  insideCount: number
  isEveryCellNearEdge: boolean
  isCenterClear: boolean
}

function hasOppositeMembershipNearby(params: {
  mask: Uint8Array
  x: number
  y: number
  ringPx: number
}): boolean {
  const { mask, x, y, ringPx } = params
  const isInsideMask = (mask[y * RING_SIZE + x] ?? 0) > 0

  for (let dy = -ringPx; dy <= ringPx; dy += 1) {
    for (let dx = -ringPx; dx <= ringPx; dx += 1) {
      const nx = x + dx
      const ny = y + dy

      if (nx < 0 || ny < 0 || nx >= RING_SIZE || ny >= RING_SIZE) {
        continue
      }

      if ((mask[ny * RING_SIZE + nx] ?? 0) > 0 !== isInsideMask) {
        return true
      }
    }
  }

  return false
}

export function inspectRing(mask: Uint8Array, ringPx: number): RingInspection {
  const ring = seamRingMask({ mask, width: RING_SIZE, height: RING_SIZE, ringPx })

  let insideCount = 0
  let isEveryCellNearEdge = true

  for (let y = 0; y < RING_SIZE; y += 1) {
    for (let x = 0; x < RING_SIZE; x += 1) {
      const index = y * RING_SIZE + x

      if ((ring[index] ?? 0) === 0) {
        continue
      }

      if ((mask[index] ?? 0) > 0) {
        insideCount += 1
      }

      if (!hasOppositeMembershipNearby({ mask, x, y, ringPx })) {
        isEveryCellNearEdge = false
      }
    }
  }

  const centerX = RING_MASK.x + Math.floor(RING_MASK.width / 2)
  const centerY = RING_MASK.y + Math.floor(RING_MASK.height / 2)
  const isCenterClear = (ring[centerY * RING_SIZE + centerX] ?? 0) === 0

  return { insideCount, isEveryCellNearEdge, isCenterClear }
}
