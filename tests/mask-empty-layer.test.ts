import { describe, expect, it } from 'vitest'

import sharp from 'sharp'

import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { maskAreaSources } from '@/server/tools/mask/area-sources'
import { promptAreasOf } from '@/server/tools/mask/prepare'

const SIDE = 8

async function maskDataUrl(params: { filled: boolean }): Promise<string> {
  const mask = new Uint8Array(SIDE * SIDE)

  if (params.filled) {
    for (let y = 2; y < 6; y += 1) {
      for (let x = 2; x < 6; x += 1) {
        mask[y * SIDE + x] = 255
      }
    }
  }

  const png = await sharp(Buffer.from(mask), {
    raw: { width: SIDE, height: SIDE, channels: 1 },
  })
    .png()
    .toBuffer()

  return `data:image/png;base64,${png.toString('base64')}`
}

async function inputOf(masks: string[]): Promise<ImageGenerationInput> {
  return {
    presetId: 'gpt-image-2.6-sunburst',
    prompt: '',
    count: 1,
    aspectRatio: '1:1',
    resolution: null,
    quality: null,
    background: null,
    references: [],
    seed: null,
    maskPrimaryImageId: null,
    masks,
    maskMode: {
      transport: 'guide',
      feather: 0,
      regions: masks.map((_, index) => {
        return { index: index + 1, maskId: `mask-${String(index + 1)}`, refIds: [] }
      }),
    },
  }
}

describe('empty mask layers', () => {
  it('skips an empty layer and keeps the painted one', async () => {
    const empty = await maskDataUrl({ filled: false })
    const filled = await maskDataUrl({ filled: true })
    const input = await inputOf([empty, filled])

    const sources = await maskAreaSources({
      input,
      referenceIds: [],
      isRefFileNeeded: false,
    })

    expect(sources).toHaveLength(1)
    expect(sources[0]?.rect).toEqual({ x: 0.25, y: 0.25, w: 0.5, h: 0.5 })
  })

  it('renumbers the kept areas from one', async () => {
    const filled = await maskDataUrl({ filled: true })
    const input = await inputOf([filled, filled])

    const sources = await maskAreaSources({
      input,
      referenceIds: [],
      isRefFileNeeded: false,
    })

    expect(
      promptAreasOf(sources).map((area) => {
        return area.number
      }),
    ).toEqual([1, 2])
  })
})
