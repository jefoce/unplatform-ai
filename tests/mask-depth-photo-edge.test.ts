import { describe, expect, it } from 'vitest'

import { alphaSupportBox } from '@/server/tools/mask/border-distance'
import { buildDepthGuard } from '@/server/tools/mask/depth-guard'

describe('mask depth guard photo edge', () => {
  it('does not seed the photo edge as a mask boundary', () => {
    const width = 100
    const height = 60
    const alpha = new Uint8Array(width * height)
    const depthData = new Float32Array(width * height)

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x

        depthData[index] = x < 70 ? 0.2 : 0.8

        if (x >= 40 && y >= 20 && y < 40) {
          alpha[index] = 255
        }
      }
    }

    const box = alphaSupportBox({ alpha, width, height })

    if (box === null) {
      throw new Error('missing depth fixture box')
    }

    const guard = buildDepthGuard({
      alpha,
      width,
      height,
      box,
      depth: { data: depthData, width, height },
    })

    expect(guard).not.toBeNull()

    if (guard === null) {
      return
    }

    const edgeIndex = (30 - box.top) * box.width + (width - 1 - box.left)

    expect(guard.layerDistance[edgeIndex] ?? 0).toBeGreaterThan(0)
  })
})
