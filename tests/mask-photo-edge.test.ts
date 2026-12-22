import { describe, expect, it } from 'vitest'

import { blurModelToMatch } from '@/server/tools/mask/blur-match'
import { alphaSupportBox, maskBorderDistances } from '@/server/tools/mask/border-distance'
import { mixMaskBorder } from '@/server/tools/mask/border-mix'
import { structureSeamWeights } from '@/server/tools/mask/seam-cut'
import { measureSharpness } from '@/server/tools/mask/sharpness'
import { matchBandTone } from '@/server/tools/mask/tone-match'

import { channelAt, type RgbaColor, solidPixels } from './helpers/mask-border-fixture'

const SOURCE: RgbaColor = [20, 40, 60, 255]
const MODEL: RgbaColor = [220, 200, 180, 255]

interface SideRect {
  left: number
  top: number
  width: number
  height: number
}

interface EdgeCase {
  name: string
  rect: SideRect
  edgeX: number
  edgeY: number
  maskEdgeX: number
  maskEdgeY: number
}

const WIDTH = 160
const HEIGHT = 120
const BAND_PX = 8

const EDGE_CASES: readonly EdgeCase[] = [
  {
    name: 'left',
    rect: { left: 0, top: 36, width: 48, height: 48 },
    edgeX: 0,
    edgeY: 60,
    maskEdgeX: 47,
    maskEdgeY: 60,
  },
  {
    name: 'right',
    rect: { left: 112, top: 36, width: 48, height: 48 },
    edgeX: 159,
    edgeY: 60,
    maskEdgeX: 112,
    maskEdgeY: 60,
  },
  {
    name: 'top',
    rect: { left: 56, top: 0, width: 48, height: 48 },
    edgeX: 80,
    edgeY: 0,
    maskEdgeX: 80,
    maskEdgeY: 47,
  },
  {
    name: 'bottom',
    rect: { left: 56, top: 72, width: 48, height: 48 },
    edgeX: 80,
    edgeY: 119,
    maskEdgeX: 80,
    maskEdgeY: 72,
  },
  {
    name: 'corner',
    rect: { left: 112, top: 72, width: 48, height: 48 },
    edgeX: 159,
    edgeY: 119,
    maskEdgeX: 112,
    maskEdgeY: 72,
  },
]

function rectAlpha(rect: SideRect): Uint8Array {
  const alpha = new Uint8Array(WIDTH * HEIGHT)

  for (let y = rect.top; y < rect.top + rect.height; y += 1) {
    for (let x = rect.left; x < rect.left + rect.width; x += 1) {
      alpha[y * WIDTH + x] = 255
    }
  }

  return alpha
}

describe('mask photo edge', () => {
  for (const item of EDGE_CASES) {
    it(`keeps the model at the ${item.name} photo edge and blends at its mask edge`, () => {
      const alpha = rectAlpha(item.rect)
      const source = solidPixels({ width: WIDTH, height: HEIGHT, color: SOURCE })
      const base = solidPixels({ width: WIDTH, height: HEIGHT, color: MODEL })

      const out = mixMaskBorder({
        source,
        base: base.data,
        alpha,
        width: WIDTH,
        height: HEIGHT,
        bandPx: BAND_PX,
      })

      expect(channelAt(out, item.edgeX, item.edgeY, WIDTH, 0)).toBe(MODEL[0])
      expect(channelAt(out, item.maskEdgeX, item.maskEdgeY, WIDTH, 0)).toBe(SOURCE[0])
    })
  }
})

describe('mask photo edge tone', () => {
  it('keeps the model tone at the photo edge', () => {
    const width = 40
    const height = 32
    const alpha = new Uint8Array(width * height)

    for (let y = 8; y < 24; y += 1) {
      for (let x = 16; x < width; x += 1) {
        alpha[y * width + x] = 255
      }
    }

    const source = solidPixels({ width, height, color: [10, 10, 10, 255] })
    const model = solidPixels({ width, height, color: [200, 200, 200, 255] })

    const result = matchBandTone({
      source,
      model,
      alpha,
      width,
      height,
      bandPx: 4,
    })

    expect(channelAt(result.model.data, width - 1, 16, width, 0)).toBe(200)
  })
})

describe('mask photo edge seam weights', () => {
  it('keeps the seam weight at the model and smooth moving in from a photo edge', () => {
    const width = 192
    const height = 144
    const alpha = new Uint8Array(width * height)
    const sourceData = Buffer.alloc(width * height * 4)
    const modelData = Buffer.alloc(width * height * 4)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4

        sourceData[offset] = 40 + Math.round(x * 0.5)
        sourceData[offset + 1] = 50 + Math.round(y * 0.8)
        sourceData[offset + 2] = 90 + Math.round((x + y) * 0.2)
        sourceData[offset + 3] = 255
        sourceData.copy(modelData, offset, offset, offset + 4)

        if (x >= 64 && y >= 24 && y < 120) {
          alpha[y * width + x] = 255
        }
      }
    }

    const box = alphaSupportBox({ alpha, width, height })

    if (box === null) {
      throw new Error('missing photo edge fixture box')
    }

    const distances = maskBorderDistances({ alpha, width, height, box })

    const field = structureSeamWeights({
      source: { data: sourceData, width, height },
      model: { data: modelData, width, height },
      alpha,
      width,
      height,
      bandPx: 16,
    })

    expect(field).not.toBeNull()

    if (field === null) {
      return
    }

    const weightAt = (x: number, y: number): number => {
      return field.weights[(y - field.box.top) * field.box.width + (x - field.box.left)] ?? 0
    }

    const row = 72
    let previous = weightAt(width - 1, row)

    expect(previous).toBe(255)

    for (let x = width - 2; x >= width - 16; x -= 1) {
      const weight = weightAt(x, row)

      expect(Math.abs(weight - previous)).toBeLessThanOrEqual(8)
      previous = weight
    }

    const edgeIndex = (row - box.top) * box.width + box.width - 1

    expect(distances[edgeIndex]).toBeGreaterThan(16)
  })
})

describe('mask photo edge blur', () => {
  it('does not blur the model at the photo edge', () => {
    const width = 80
    const height = 100
    const modelData = Buffer.alloc(width * height * 4)
    const sourceData = Buffer.alloc(width * height * 4)
    const alpha = new Uint8Array(width * height)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const offset = (y * width + x) * 4
        const base = Math.min(210, 20 + Math.round((x - 40) * 3 + (y - 10)))
        const value = Math.min(255, Math.max(0, base + ((x + y) % 2 === 0 ? -100 : 100)))

        modelData[offset] = value
        modelData[offset + 1] = value
        modelData[offset + 2] = value
        modelData[offset + 3] = 255
        sourceData[offset] = base
        sourceData[offset + 1] = base
        sourceData[offset + 2] = base
        sourceData[offset + 3] = 255

        if (x >= 40 && y >= 10 && y < 90) {
          alpha[y * width + x] = 255
        }
      }
    }

    const source = { data: sourceData, width, height }
    const model = { data: modelData, width, height }
    const box = alphaSupportBox({ alpha, width, height })

    if (box === null) {
      throw new Error('missing blur fixture box')
    }

    const sharpness = measureSharpness({ source, model, box })
    const distances = maskBorderDistances({ alpha, width, height, box })

    const bandField = {
      box,
      basePx: 16,
      maxPx: 16,
      values: new Uint16Array(box.width * box.height).fill(16),
    }

    const result = blurModelToMatch({ model, alpha, sharpness, bandField, distances })
    const edgeOffset = (50 * width + width - 1) * 4

    expect(result.blurPx).toBe(2)
    expect(result.model.data[edgeOffset]).toBe(modelData[edgeOffset])
    expect(result.model.data[edgeOffset + 1]).toBe(modelData[edgeOffset + 1])
    expect(result.model.data[edgeOffset + 2]).toBe(modelData[edgeOffset + 2])
  })
})
