import fs from 'node:fs/promises'

import { beforeEach, describe, expect, it, vi } from 'vitest'

import { MASK_RING_REPAIR } from '@/core/constants'
import { maskCompositeDetailLine, MaskCompositeReportSchema } from '@/core/mask/composite-report'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { measureMaskSeam, repairMaskSeam, seamRingMask } from '@/server/tools/mask/ring-repair'

import {
  compositeRingFixture,
  countingRingExecutor,
  inspectRing,
} from './helpers/mask-ring-repair-check'
import {
  readRingFixture,
  RING_MASK,
  RING_SIZE,
  writeRingRepairFixture,
} from './helpers/mask-ring-repair-fixture'

const spawnSpy = vi.hoisted(() => {
  return vi.fn()
})

vi.mock('@/server/tools/onnx/engine-spawn', () => {
  return { spawnEngine: spawnSpy, engineEntry: vi.fn() }
})

beforeEach(() => {
  spawnSpy.mockClear()
})

function countChangedRingPixels(params: {
  ring: Uint8Array
  before: Buffer
  after: Buffer
}): number {
  const { ring, before, after } = params
  let changed = 0

  for (const [index, value] of ring.entries()) {
    if ((value ?? 0) === 0) {
      continue
    }

    const offset = index * 4

    if (!after.subarray(offset, offset + 4).equals(before.subarray(offset, offset + 4))) {
      changed += 1
    }
  }

  return changed
}

function assertOutsideRingIdentical(params: {
  ring: Uint8Array
  before: Buffer
  after: Buffer
}): void {
  const { ring, before, after } = params

  for (const [index, value] of ring.entries()) {
    if ((value ?? 0) > 0) {
      continue
    }

    const offset = index * 4

    expect(after.subarray(offset, offset + 4)).toEqual(before.subarray(offset, offset + 4))
  }
}

describe('mask ring repair trigger', () => {
  it('repairs a high seam with the injected clean up executor', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const baseline = await compositeRingFixture({ fixture })
      const { source } = await readRingFixture(fixture)

      expect(baseline.report.repair).toEqual({ state: 'skipped', reason: 'no model' })

      const before = measureMaskSeam({
        composite: baseline.pixels,
        source,
        mask: baseline.alpha,
        ringPx: MASK_RING_REPAIR.ringPx,
      })

      expect(before).toBeGreaterThan(MASK_RING_REPAIR.threshold)

      const counter = { calls: 0 }

      const repaired = await compositeRingFixture({
        fixture,
        executor: countingRingExecutor(counter),
      })

      expect(counter.calls).toBe(1)
      expect(repaired.report.repair).toEqual({ state: 'lama' })
      expect(maskCompositeDetailLine(repaired.report)).toContain('Repair: lama')

      const after = measureMaskSeam({
        composite: repaired.pixels,
        source,
        mask: repaired.alpha,
        ringPx: MASK_RING_REPAIR.ringPx,
      })

      expect(after).toBeLessThan(before)

      const ring = seamRingMask({
        mask: baseline.alpha,
        width: RING_SIZE,
        height: RING_SIZE,
        ringPx: MASK_RING_REPAIR.ringPx,
      })

      expect(
        countChangedRingPixels({ ring, before: baseline.raw, after: repaired.raw }),
      ).toBeGreaterThan(0)

      assertOutsideRingIdentical({ ring, before: baseline.raw, after: repaired.raw })
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask ring repair skips', () => {
  it('skips a low seam without calling the executor', async () => {
    const fixture = await writeRingRepairFixture('clear')

    try {
      const baseline = await compositeRingFixture({ fixture })
      const counter = { calls: 0 }

      const skipped = await compositeRingFixture({
        fixture,
        executor: countingRingExecutor(counter),
      })

      expect(counter.calls).toBe(0)
      expect(skipped.report.repair).toBeUndefined()
      expect(maskCompositeDetailLine(skipped.report)).not.toContain('Repair:')
      expect(skipped.raw.equals(baseline.raw)).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('skips when the clean up model is not installed without spawning', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const skipped = await compositeRingFixture({ fixture })

      expect(skipped.report.repair).toEqual({ state: 'skipped', reason: 'no model' })
      expect(maskCompositeDetailLine(skipped.report)).toContain('Repair: skipped (no model)')
      expect(spawnSpy).not.toHaveBeenCalled()
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('keeps the blend and records a reason when the engine fails', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const baseline = await compositeRingFixture({ fixture })

      const failing = await compositeRingFixture({
        fixture,
        executor: {
          run: () => {
            return Promise.reject(new Error('clean-up worker failed'))
          },
        },
      })

      expect(failing.report.repair).toEqual({ state: 'skipped', reason: 'clean-up worker failed' })

      expect(maskCompositeDetailLine(failing.report)).toContain(
        'Repair: skipped (clean-up worker failed)',
      )

      expect(failing.raw.equals(baseline.raw)).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })

  it('leaves Simple byte-identical and never calls the executor', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const baseline = await compositeRingFixture({ fixture, blending: 'simple' })
      const counter = { calls: 0 }

      const simple = await compositeRingFixture({
        fixture,
        blending: 'simple',
        executor: countingRingExecutor(counter),
      })

      expect(counter.calls).toBe(0)
      expect(simple.report.repair).toBeUndefined()
      expect(simple.raw.equals(baseline.raw)).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask ring shape', () => {
  it('keeps the ring thin around the seam', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const { mask } = await readRingFixture(fixture)
      const inspection = inspectRing(mask, MASK_RING_REPAIR.ringPx)

      expect(inspection.insideCount).toBeGreaterThan(0)
      expect(inspection.insideCount).toBeLessThan(RING_MASK.width * RING_MASK.height * 0.5)
      expect(inspection.isEveryCellNearEdge).toBe(true)
      expect(inspection.isCenterClear).toBe(true)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})

describe('mask ring repair report tokens', () => {
  it('renders repair tokens and keeps legacy reports parsing', () => {
    const legacy = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'none',
      seam: 'structure',
    })

    expect(maskCompositeDetailLine(legacy)).not.toContain('Repair:')

    const repaired = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'none',
      seam: 'structure',
      repair: { state: 'lama' },
    })

    expect(maskCompositeDetailLine(repaired)).toContain('Repair: lama')

    const skipped = MaskCompositeReportSchema.parse({
      blending: 'natural',
      edge: 'feather',
      blend: 'border',
      color: 'none',
      seam: 'structure',
      repair: { state: 'skipped', reason: 'no model' },
    })

    expect(maskCompositeDetailLine(skipped)).toContain('Repair: skipped (no model)')
  })

  it('guards degenerate masks without calling the executor', async () => {
    const fixture = await writeRingRepairFixture('visible')

    try {
      const { source } = await readRingFixture(fixture)

      const composite: RgbaPixels = {
        data: Buffer.from(source.data),
        width: RING_SIZE,
        height: RING_SIZE,
      }

      const counter = { calls: 0 }
      const executor = countingRingExecutor(counter)

      const empty = await repairMaskSeam({
        composite,
        source,
        mask: new Uint8Array(RING_SIZE * RING_SIZE),
        executor,
      })

      expect(empty.repair).toBeUndefined()
      expect(empty.pixels.equals(composite.data)).toBe(true)

      const full = await repairMaskSeam({
        composite,
        source,
        mask: new Uint8Array(RING_SIZE * RING_SIZE).fill(255),
        executor,
      })

      expect(full.repair).toBeUndefined()
      expect(counter.calls).toBe(0)
    } finally {
      await fs.rm(fixture.root, { recursive: true, force: true })
    }
  })
})
