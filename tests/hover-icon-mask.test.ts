import { describe, expect, it } from 'vitest'

import { maskDiff, maskFromPixels } from './e2e/lib/icon-mask.mjs'

const FILL_REST = 150
const FILL_HOVER = 184
const ICON_LUMA = 255

interface SyntheticImageParams {
  fillLuma: number
  iconLuma: number
}

function syntheticImage(params: SyntheticImageParams) {
  const { fillLuma, iconLuma } = params
  const size = 8
  const data = new Uint8ClampedArray(size * size * 3)

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const isIcon = x >= 3 && x <= 4 && y >= 3 && y <= 4
      const value = isIcon ? iconLuma : fillLuma
      const offset = (y * size + x) * 3

      data[offset] = value
      data[offset + 1] = value
      data[offset + 2] = value
    }
  }

  return { data, info: { width: size, height: size } }
}

describe('hover icon mask extraction', () => {
  it('keeps the icon mask equal when the fill tint crosses the old luma threshold', () => {
    const rest = maskFromPixels(
      syntheticImage({ fillLuma: FILL_REST, iconLuma: ICON_LUMA }),
      FILL_REST,
    )

    const hover = maskFromPixels(
      syntheticImage({ fillLuma: FILL_HOVER, iconLuma: ICON_LUMA }),
      FILL_HOVER,
    )

    expect(rest.count).toBe(4)
    expect(hover.count).toBe(4)
    expect(maskDiff(rest, hover)).toBe(0)
  })
})
