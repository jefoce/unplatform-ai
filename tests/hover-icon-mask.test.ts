import { describe, expect, it } from 'vitest'

import { alphaMatteFromPixels, buttonLevels, compareAlphaMasks } from './e2e/lib/icon-mask.mjs'

const FILL_REST = 23
const FILL_HOVER = 43
const ICON_LUMA = 250
const EDGE_ALPHA = 0.305
const SIZE = 32
const CENTROID_SHIFT_MAX_PX = 0.25

interface SyntheticImageParams {
  fillLuma: number
  iconLuma: number
  iconX: number
  iconY: number
}

function syntheticImage(params: SyntheticImageParams) {
  const { fillLuma, iconLuma, iconX, iconY } = params
  const data = new Uint8ClampedArray(SIZE * SIZE * 3)
  const edgeLuma = Math.round(fillLuma + EDGE_ALPHA * (iconLuma - fillLuma))

  for (let y = 0; y < SIZE; y += 1) {
    for (let x = 0; x < SIZE; x += 1) {
      const isIcon = x >= iconX && x < iconX + 4 && y >= iconY && y < iconY + 4
      const isEdge = x === iconX - 1 && y === iconY + 1
      let value = fillLuma

      if (isIcon) {
        value = iconLuma
      }

      if (isEdge) {
        value = edgeLuma
      }

      const offset = (y * SIZE + x) * 3

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
    }
  }

  return { data, info: { width: SIZE, height: SIZE } }
}

function sampleLevels(pixels: ReturnType<typeof syntheticImage>) {
  return buttonLevels({
    pixels,
    buttonRect: { left: 0, top: 0, width: SIZE, height: SIZE },
    clipOrigin: { x: 0, y: 0 },
    dpr: 1,
  })
}

describe('hover icon alpha matte', () => {
  it('keeps the mask and centroid still when only the fill tint changes', () => {
    const restPixels = syntheticImage({
      fillLuma: FILL_REST,
      iconLuma: ICON_LUMA,
      iconX: 14,
      iconY: 14,
    })

    const hoverPixels = syntheticImage({
      fillLuma: FILL_HOVER,
      iconLuma: ICON_LUMA,
      iconX: 14,
      iconY: 14,
    })

    const restLevels = sampleLevels(restPixels)
    const hoverLevels = sampleLevels(hoverPixels)

    expect(restLevels.fill).toBeCloseTo(FILL_REST, 5)
    expect(restLevels.icon).toBeCloseTo(ICON_LUMA, 5)
    expect(hoverLevels.fill).toBeCloseTo(FILL_HOVER, 5)
    expect(hoverLevels.icon).toBeCloseTo(ICON_LUMA, 5)

    const edgeOffset = (15 * SIZE + 13) * 3
    const restEdge = restPixels.data[edgeOffset] ?? FILL_REST
    const hoverEdge = hoverPixels.data[edgeOffset] ?? FILL_HOVER
    const restEdgeDelta = Math.abs(restEdge - FILL_REST)
    const hoverEdgeDelta = Math.abs(hoverEdge - FILL_HOVER)

    expect(restEdgeDelta).toBeGreaterThan(68)
    expect(hoverEdgeDelta).toBeLessThanOrEqual(68)

    const rest = alphaMatteFromPixels(restPixels, restLevels)
    const hover = alphaMatteFromPixels(hoverPixels, hoverLevels)
    const comparison = compareAlphaMasks(rest, hover)

    expect(rest.count).toBe(16)
    expect(hover.count).toBe(16)
    expect(comparison.differingAtHalf).toBe(0)

    const shift = comparison.centroidShift ?? Number.POSITIVE_INFINITY

    expect(comparison.centroidShift).not.toBeNull()
    expect(shift).toBeLessThanOrEqual(CENTROID_SHIFT_MAX_PX)
  })

  it('rejects an icon shifted by one pixel', () => {
    const restPixels = syntheticImage({
      fillLuma: FILL_REST,
      iconLuma: ICON_LUMA,
      iconX: 14,
      iconY: 14,
    })

    const hoverPixels = syntheticImage({
      fillLuma: FILL_HOVER,
      iconLuma: ICON_LUMA,
      iconX: 15,
      iconY: 14,
    })

    const rest = alphaMatteFromPixels(restPixels, sampleLevels(restPixels))
    const hover = alphaMatteFromPixels(hoverPixels, sampleLevels(hoverPixels))
    const comparison = compareAlphaMasks(rest, hover)

    const shift = comparison.centroidShift ?? 0

    expect(comparison.centroidShift).not.toBeNull()
    expect(shift).toBeGreaterThan(CENTROID_SHIFT_MAX_PX)
    expect(comparison.differingAtHalf).toBeGreaterThan(0)
  })
})
