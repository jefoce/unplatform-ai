import os from 'node:os'

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { decoderOf, estimateMlxMemoryBytes } from '@/core/mlx/memory'
import { canStreamRun } from '@/core/mlx/streaming'
import { fitToMemory, memoryLimitBytes, type MlxRun, runShapeOf } from '@/server/mlx/memory-guard'
import { loadMessageOf } from '@/server/mlx/run-message'
import { setMlxMemoryLimit } from '@/server/mlx/service'

import { mlxModelFor } from './helpers/mlx-model'

const GB = 1_000_000_000

/** Original model, side in pixels, and the measured peak of a streamed run in GB. */
const PEAKS: readonly (readonly [string, number, number])[] = [
  ['black-forest-labs/FLUX.2-klein-4B', 1024, 2.5],
  ['black-forest-labs/FLUX.2-klein-4B', 2048, 6.5],
  ['black-forest-labs/FLUX-3-Image-klein', 1024, 2.8],
  ['black-forest-labs/FLUX-3-Image-klein', 2048, 6.6],
  ['Tongyi-MAI/Z-Image-Turbo', 1024, 2.4],
  ['Tongyi-MAI/Z-Image-Turbo', 2048, 6.6],
  ['baidu/ERNIE-Image-Turbo', 2048, 6.5],
  ['black-forest-labs/FLUX.1-dev', 1024, 2.9],
  ['black-forest-labs/FLUX.1-dev', 2048, 7],
  ['Qwen/Qwen-Image-2.1-Turbo', 1024, 4.2],
  ['Qwen/Qwen-Image-2.1-Turbo', 2048, 7.6],
  ['krea/Krea-2-Turbo', 1024, 4.5],
  ['krea/Krea-2-Turbo', 2048, 7.2],
  ['ideogram-ai/ideogram-4.6-dev', 1024, 4],
  ['ideogram-ai/ideogram-4.6-dev', 2048, 14.4],
  ['circlestone-labs/Anima', 1024, 4.4],
]

function runOf(base: string, side = 1024): MlxRun {
  return {
    model: { ...mlxModelFor(base), files: [{ path: 'a', bytes: 12 * GB, sha256: null }] },
    width: side,
    height: side,
    seconds: null,
    choice: { preset: null, loras: [], addOns: [] },
    hasReferences: false,
  }
}

function streamedGb(run: MlxRun): number {
  return estimateMlxMemoryBytes(runShapeOf({ ...run, isStreamed: true })) / GB
}

beforeEach(() => {
  vi.spyOn(os, 'totalmem').mockReturnValue(16 * GB)
})

afterEach(async () => {
  await setMlxMemoryLimit(null)
  vi.restoreAllMocks()
})

describe('models that are read from the disk while they run', () => {
  it.each(PEAKS)('knows what %s takes at %i px', (base, side, peak) => {
    const estimate = streamedGb(runOf(base, side))

    expect(estimate).toBeGreaterThan(peak * 0.98)
    expect(estimate).toBeLessThan(peak * 1.35 + 0.3)
  })

  it.each([
    ['2 s at 480p', 448, 832, 2, false, 5.4],
    ['5 s at 480p', 448, 832, 5, false, 6.8],
    ['5 s at 720p', 704, 1280, 5, false, 8.7],
    ['2 s at 480p with a reference picture', 448, 832, 2, true, 9.1],
  ])('knows what LTX-2.5 takes for %s', (_name, height, width, seconds, hasReferences, peak) => {
    const run = { ...runOf('Lightricks/LTX-2.5'), height, width, seconds, hasReferences }

    expect(streamedGb(run)).toBeGreaterThan(peak * 0.98)
    expect(streamedGb(run)).toBeLessThan(peak * 1.15)
  })

  it('uses the light video decoder for a streamed clip, unless the user chose the other', () => {
    const clip = { ...runOf('Lightricks/LTX-2.5'), height: 448, width: 832, seconds: 5 }
    const settings = { ...clip.model.settings, decoder: 'best' as const }
    const chosen = { ...clip, model: { ...clip.model, settings } }

    expect(decoderOf(runShapeOf({ ...clip, isStreamed: false }))).toBe('best')
    expect(decoderOf(runShapeOf({ ...clip, isStreamed: true }))).toBe('fast')
    expect(streamedGb(chosen)).toBeGreaterThan(20)
  })

  it('counts the LoRAs of an image, which stay in memory', () => {
    const run = runOf('krea/Krea-2-Turbo')
    const sda = { ...run.model, id: 'sda', files: [{ path: 's', bytes: 0.47 * GB, sha256: null }] }
    const fix = { ...run.model, id: 'fix', files: [{ path: 'f', bytes: 0.25 * GB, sha256: null }] }
    const choice = { preset: null, loras: [{ model: sda, scale: 1 }], addOns: [fix] }

    // Krea with its variety LoRA and the decoder without a grid. Measured: 5.5 GB.
    expect(streamedGb({ ...run, choice })).toBeGreaterThan(5.5)
    expect(streamedGb({ ...run, choice })).toBeLessThan(6)
  })

  it('counts the picture of an edit', () => {
    const edit = { ...runOf('ideogram-ai/ideogram-4.6-dev'), hasReferences: true }

    expect(streamedGb(edit)).toBeGreaterThan(5.9)
  })

  it('fits every tried image model in what an 8 GB Mac can give', () => {
    vi.spyOn(os, 'totalmem').mockReturnValue(8 * GB)

    for (const [base] of PEAKS) {
      expect(streamedGb(runOf(base)), base).toBeLessThan(memoryLimitBytes() / GB)
    }
  })

  it('streams only when the usual way does not fit in what is free', () => {
    const run = runOf('Qwen/Qwen-Image-2.1-Turbo')

    expect(fitToMemory(run, 60 * GB).isStreamed).toBe(false)
    expect(fitToMemory(run, 10 * GB).isStreamed).toBe(true)
    expect(loadMessageOf(fitToMemory(run, 10 * GB)).stream).toBe(true)
  })

  it('never streams what the files do not hold, or nobody has tried', () => {
    const run = {
      base: 'krea/Krea-2-Turbo',
      loadBits: null,
      isUnverified: false,
      hasReferenceModel: false,
    }

    expect(canStreamRun(run)).toBe(true)
    expect(canStreamRun({ ...run, loadBits: 4 })).toBe(false)
    expect(canStreamRun({ ...run, isUnverified: true })).toBe(false)
    expect(canStreamRun({ ...run, base: 'briaai/FIBO' })).toBe(false)
  })
})

describe('memory limit of the user', () => {
  it('lowers what a run may take, and never goes above what the Mac can give', async () => {
    expect((await setMlxMemoryLimit(6)).memoryLimitBytes).toBe(6 * GB)
    expect(memoryLimitBytes()).toBe(6 * GB)

    expect((await setMlxMemoryLimit(500)).memoryLimitBytes).toBe(12 * GB)
    expect((await setMlxMemoryLimit(null)).memoryLimitBytes).toBe(12 * GB)
  })
})
