import { describe, expect, it } from 'vitest'

import { matchMaskGrain } from '@/server/tools/mask/grain-match'
import type { RgbaPixels } from '@/server/tools/mask/pixels'

function noiseAt(x: number, y: number, amplitude: number): number {
  const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0
  const unit = (hash % 4096) / 4095 - 0.5

  return Math.round(unit * 2 * amplitude)
}

function writeSamples(): { source: Buffer; model: Buffer; mask: Uint8Array } {
  const width = 96
  const height = 96
  const source = Buffer.alloc(width * height * 4)
  const model = Buffer.alloc(width * height * 4)
  const mask = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 4
      const sourceValue = 140 + noiseAt(x, y, 21.5)
      const modelValue = 140 + noiseAt(x + 17, y + 31, 16.3)

      source[offset] = sourceValue
      source[offset + 1] = sourceValue
      source[offset + 2] = sourceValue
      source[offset + 3] = 255
      model[offset] = modelValue
      model[offset + 1] = modelValue
      model[offset + 2] = modelValue
      model[offset + 3] = 255

      if (x >= 32 && x < 64 && y >= 24 && y < 72) {
        mask[y * width + x] = 255
      }
    }
  }

  return { source, model, mask }
}

describe('grain match skip', () => {
  it('runs grain match when source and model both exceed the clean noise floor', () => {
    const width = 96
    const height = 96
    const { source, model, mask } = writeSamples()
    const modelPixels: RgbaPixels = { data: model, width, height }

    const report = matchMaskGrain({
      source: { data: source, width, height },
      model: modelPixels,
      mask,
      seed: 1,
    })

    // The GPT record has source noise 9.58 and model noise 7.19, both above the
    // 8 deltaE floor for the source and not clean enough to skip grain match.
    expect(report.isMatched).toBe(true)
    expect(report.skipReason).toBeUndefined()
    expect(report.sourceNoise).toBeGreaterThan(8)
    expect(report.modelNoise).toBeGreaterThan(5)
    expect(report.grainSigma).toBeGreaterThan(0)
  })
})
