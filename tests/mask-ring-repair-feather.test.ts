import fs from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { MASK_RING_REPAIR } from '@/core/constants'
import { dilateMask } from '@/server/tools/mask/dilate'
import { seamFeatherAlpha, seamRingMask } from '@/server/tools/mask/ring-repair'

import {
  readRingFixture,
  RING_SIZE,
  writeRingRepairFixture,
} from './helpers/mask-ring-repair-fixture'

function maxNeighborAlphaStep(alpha: Uint8Array): number {
  let maxStep = 0

  for (let y = 0; y < RING_SIZE; y += 1) {
    for (let x = 0; x < RING_SIZE; x += 1) {
      const index = y * RING_SIZE + x
      const value = alpha[index] ?? 0

      if (x + 1 < RING_SIZE) {
        maxStep = Math.max(maxStep, Math.abs(value - (alpha[index + 1] ?? 0)))
      }

      if (y + 1 < RING_SIZE) {
        maxStep = Math.max(maxStep, Math.abs(value - (alpha[index + RING_SIZE] ?? 0)))
      }
    }
  }

  return maxStep
}

describe('mask ring repair feather', () => {
  it('fades ring alpha smoothly across the ring boundary', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const { mask } = await readRingFixture(fixture)

      const ring = seamRingMask({
        mask,
        width: RING_SIZE,
        height: RING_SIZE,
        ringPx: MASK_RING_REPAIR.ringPx,
      })

      const alpha = seamFeatherAlpha({
        ring,
        width: RING_SIZE,
        height: RING_SIZE,
        featherPx: MASK_RING_REPAIR.featherPx,
      })

      const halo = dilateMask({
        mask: ring,
        width: RING_SIZE,
        height: RING_SIZE,
        radius: MASK_RING_REPAIR.featherPx,
      })

      const hasOutsideRamp = alpha.some((value, index) => {
        return (ring[index] ?? 0) === 0 && (halo[index] ?? 0) > 0 && value > 0
      })

      expect(maxNeighborAlphaStep(alpha)).toBeLessThanOrEqual(64)
      expect(hasOutsideRamp).toBe(true)

      for (const [index, value] of halo.entries()) {
        if ((value ?? 0) === 0) {
          expect(alpha[index]).toBe(0)
        }
      }
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
