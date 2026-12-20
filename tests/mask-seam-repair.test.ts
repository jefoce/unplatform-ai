import fs from 'node:fs/promises'

import { describe, expect, it } from 'vitest'

import { MASK_SEAM } from '@/core/constants'
import { maskCompositeDetailLine, MaskCompositeReportSchema } from '@/core/mask/composite-report'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { measureSeam } from '@/server/tools/mask/seam-metric'
import { repairMaskSeam } from '@/server/tools/mask/seam-repair'
import { seamRingMask } from '@/server/tools/mask/seam-ring'

import {
  compositeSeamFixture,
  countingSeamExecutor,
  edgeColourDeltaE,
  inspectSeamRing,
} from './helpers/mask-seam-repair-check'
import {
  readSeamFixture,
  SEAM_MASK,
  SEAM_SIZE,
  writeSeamRepairFixture,
} from './helpers/mask-seam-repair-fixture'

function assertOutsideRingIdentical(params: {
  ring: Uint8Array
  before: Buffer
  after: Buffer
}): void {
  const { ring, before, after } = params

  for (const [index, element] of ring.entries()) {
    if ((element ?? 0) > 0) {
      continue
    }

    const offset = index * 4

    expect(after.subarray(offset, offset + 4)).toEqual(before.subarray(offset, offset + 4))
  }
}

describe('mask seam repair', () => {
  it('repairs a visible seam with the injected clean up executor', async () => {
    const fixture = await writeSeamRepairFixture('visible')

    try {
      const { source, mask } = await readSeamFixture(fixture)
      const baseline = await compositeSeamFixture(fixture)

      expect(baseline.report.seam).toBe('skipped')
      expect(baseline.report.seamReason).toBe('no clean-up model installed')

      const counter = { calls: 0 }
      const repaired = await compositeSeamFixture(fixture, countingSeamExecutor(counter))

      expect(counter.calls).toBe(1)
      expect(repaired.report.seam).toBe('repaired')
      expect(repaired.report.seamReason).toBeUndefined()
      expect(maskCompositeDetailLine(repaired.report)).toContain('Seam: repaired')

      const before = measureSeam({
        composite: baseline.pixels,
        source,
        mask,
        ringPx: MASK_SEAM.ring,
      })

      const after = measureSeam({
        composite: repaired.pixels,
        source,
        mask,
        ringPx: MASK_SEAM.ring,
      })

      expect(before).toBeGreaterThan(MASK_SEAM.deltaE)
      expect(after).toBeLessThan(before)
      expect(after).toBeLessThanOrEqual(MASK_SEAM.deltaE)

      expect(edgeColourDeltaE({ composite: repaired.pixels, source, mask })).toBeLessThan(
        edgeColourDeltaE({ composite: baseline.pixels, source, mask }),
      )

      const ring = seamRingMask({
        mask,
        width: SEAM_SIZE,
        height: SEAM_SIZE,
        ringPx: MASK_SEAM.ring,
      })

      assertOutsideRingIdentical({ ring, before: baseline.raw, after: repaired.raw })
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask seam repair skip', () => {
  it('skips a clear seam with pixels identical to the blend', async () => {
    const fixture = await writeSeamRepairFixture('clear')

    try {
      const baseline = await compositeSeamFixture(fixture)
      const counter = { calls: 0 }
      const skipped = await compositeSeamFixture(fixture, countingSeamExecutor(counter))

      expect(counter.calls).toBe(0)
      expect(skipped.report.seam).toBe('clear')
      expect(skipped.report.seamReason).toBeUndefined()
      expect(maskCompositeDetailLine(skipped.report)).toContain('Seam: clear')
      expect(skipped.raw.equals(baseline.raw)).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('limits the ring mask to the thin edge around the area', async () => {
    const fixture = await writeSeamRepairFixture('visible')

    try {
      const { mask } = await readSeamFixture(fixture)
      const inspection = inspectSeamRing(mask)

      expect(inspection.insideCount).toBeGreaterThan(0)
      expect(inspection.insideCount).toBeLessThan(SEAM_MASK.width * SEAM_MASK.height * 0.5)
      expect(inspection.isEveryCellNearEdge).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask seam repair engine fallback', () => {
  it('keeps the blend and records a reason when the engine fails', async () => {
    const fixture = await writeSeamRepairFixture('visible')

    try {
      const { source, mask } = await readSeamFixture(fixture)
      const visible = await compositeSeamFixture(fixture)

      const composite: RgbaPixels = {
        data: Buffer.from(visible.raw),
        width: SEAM_SIZE,
        height: SEAM_SIZE,
      }

      const failing = await repairMaskSeam({
        composite,
        source,
        mask,
        executor: {
          run: () => {
            return Promise.reject(new Error('clean-up worker failed'))
          },
        },
      })

      expect(failing.seam).toBe('skipped')
      expect(failing.seamReason).toBe('clean-up worker failed')
      expect(failing.pixels.equals(visible.raw)).toBe(true)

      const missing = await repairMaskSeam({ composite, source, mask })

      expect(missing.seam).toBe('skipped')
      expect(missing.seamReason).toBe('no clean-up model installed')
      expect(missing.pixels.equals(visible.raw)).toBe(true)

      const report = MaskCompositeReportSchema.parse({
        edge: 'feather',
        blend: 'poisson',
        seam: missing.seam,
        seamReason: missing.seamReason,
      })

      expect(maskCompositeDetailLine(report)).toContain(
        'Seam: skipped (no clean-up model installed)',
      )
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask seam repair mask guards', () => {
  it('guards degenerate masks without calling the engine', async () => {
    const fixture = await writeSeamRepairFixture('visible')

    try {
      const { source, mask } = await readSeamFixture(fixture)
      const composite: RgbaPixels = { data: source.data, width: SEAM_SIZE, height: SEAM_SIZE }
      const counter = { calls: 0 }
      const executor = countingSeamExecutor(counter)

      const empty = await repairMaskSeam({
        composite,
        source,
        mask: new Uint8Array(SEAM_SIZE * SEAM_SIZE),
        executor,
      })

      expect(empty.seam).toBe('clear')
      expect(empty.pixels.equals(composite.data)).toBe(true)

      const full = await repairMaskSeam({
        composite,
        source,
        mask: new Uint8Array(SEAM_SIZE * SEAM_SIZE).fill(255),
        executor,
      })

      expect(full.seam).toBe('clear')
      expect(counter.calls).toBe(0)
      expect(measureSeam({ composite, source, mask, ringPx: MASK_SEAM.ring })).toBe(0)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
