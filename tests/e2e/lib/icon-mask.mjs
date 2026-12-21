const ICON_MASK_DELTA = 68

/**
 * Reads one pixel's luma from an RGB raw buffer.
 */
function lumaAt(pixels, index) {
  const offset = index * 3

  return (
    0.2126 * pixels.data[offset] +
    0.7152 * pixels.data[offset + 1] +
    0.0722 * pixels.data[offset + 2]
  )
}

/**
 * Builds the icon mask from pixels that differ from the button fill luma.
 */
export function maskFromPixels(pixels, fillLuma) {
  const total = pixels.info.width * pixels.info.height
  const mask = new Uint8Array(total)
  let count = 0
  let sumX = 0
  let sumY = 0

  for (let index = 0; index < total; index += 1) {
    if (Math.abs(lumaAt(pixels, index) - fillLuma) > ICON_MASK_DELTA) {
      mask[index] = 1
      count += 1
      sumX += index % pixels.info.width
      sumY += Math.floor(index / pixels.info.width)
    }
  }

  return {
    mask,
    count,
    width: pixels.info.width,
    height: pixels.info.height,
    centroid: count === 0 ? null : { x: sumX / count, y: sumY / count },
  }
}

/**
 * Counts the pixels that differ between two masks of the same size.
 */
export function maskDiff(left, right) {
  let diff = 0

  for (let index = 0; index < left.mask.length; index += 1) {
    if (left.mask[index] !== right.mask[index]) {
      diff += 1
    }
  }

  return diff
}

/**
 * Samples the button fill luma at a fixed point inside the crop.
 */
export function buttonBackgroundLuma(params) {
  const { pixels, buttonRect, clipOrigin, dpr } = params
  const cssX = buttonRect.left + 4 - clipOrigin.x
  const cssY = buttonRect.top + buttonRect.height / 2 - clipOrigin.y
  const column = Math.min(pixels.info.width - 1, Math.max(0, Math.round(cssX * dpr)))
  const row = Math.min(pixels.info.height - 1, Math.max(0, Math.round(cssY * dpr)))

  return lumaAt(pixels, row * pixels.info.width + column)
}
