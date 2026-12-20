import { describe, expect, it } from 'vitest'

import { fitModelColour } from '@/server/tools/mask/colour-fit'
import type { RgbaPixels } from '@/server/tools/mask/pixels'
import { buildFinalMask } from '@/server/tools/mask/post-process'

const WIDTH = 240
const HEIGHT = 240
const AREA = { x: 70, y: 70, width: 100, height: 100 }
const OUTER = { x: 68, y: 68, width: 104, height: 104 }
const INNER = { x: 72, y: 72, width: 96, height: 96 }

// The frame is four pixels wide and straddles the area edge by two pixels.
const FRAME_DELTA = 4

function inside(
  rect: { x: number; y: number; width: number; height: number },
  x: number,
  y: number,
): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height
}

function isFrame(x: number, y: number): boolean {
  return inside(OUTER, x, y) && !inside(INNER, x, y)
}

function clampChannel(value: number): number {
  return Math.max(0, Math.min(255, value))
}

function baseAt(x: number, y: number): [number, number, number] {
  return [72 + Math.round(x * 0.1), 80 + Math.round(y * 0.08), 96]
}

function makePixels(hasModel: boolean): RgbaPixels {
  const data = Buffer.alloc(WIDTH * HEIGHT * 4)

  for (let y = 0; y < HEIGHT; y += 1) {
    for (let x = 0; x < WIDTH; x += 1) {
      const [r, g, b] = baseAt(x, y)
      let lift = 0

      if (hasModel && isFrame(x, y)) {
        lift = FRAME_DELTA
      }

      const offset = (y * WIDTH + x) * 4

      data[offset] = clampChannel(r + lift)
      data[offset + 1] = clampChannel(g + lift)
      data[offset + 2] = clampChannel(b + lift)
      data[offset + 3] = 255
    }
  }

  return { data, width: WIDTH, height: HEIGHT }
}

function areaMask(): Uint8Array {
  const mask = new Uint8Array(WIDTH * HEIGHT)

  for (let y = AREA.y; y < AREA.y + AREA.height; y += 1) {
    for (let x = AREA.x; x < AREA.x + AREA.width; x += 1) {
      mask[y * WIDTH + x] = 255
    }
  }

  return mask
}

describe('mask safe margin', () => {
  it('keeps a thin glasses frame past the area edge opaque', () => {
    const source = makePixels(false)
    const model = makePixels(true)
    const area = areaMask()

    fitModelColour({ source, model, area, isFullFrame: true, isGuide: true })

    const alpha = buildFinalMask({ source, model, area, isFullFrame: true })
    let total = 0
    let opaque = 0

    for (let y = 0; y < HEIGHT; y += 1) {
      for (let x = 0; x < WIDTH; x += 1) {
        if (!isFrame(x, y)) {
          continue
        }

        total += 1

        if ((alpha[y * WIDTH + x] ?? 0) >= 242) {
          opaque += 1
        }
      }
    }

    expect(total).toBeGreaterThan(0)
    expect(opaque / total).toBeGreaterThanOrEqual(0.98)
  })
})
