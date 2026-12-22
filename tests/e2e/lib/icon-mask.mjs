const ALPHA_MASK_THRESHOLD = 0.5
const ICON_SAMPLE_INSET_CSS = 2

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

function clampIndex(value, size) {
  return Math.min(size - 1, Math.max(0, value))
}

/**
 * Samples the button fill luma at a fixed point inside the crop.
 */
export function buttonBackgroundLuma(params) {
  const { pixels, buttonRect, clipOrigin, dpr } = params
  const cssX = buttonRect.left + 4 - clipOrigin.x
  const cssY = buttonRect.top + buttonRect.height / 2 - clipOrigin.y
  const column = clampIndex(Math.round(cssX * dpr), pixels.info.width)
  const row = clampIndex(Math.round(cssY * dpr), pixels.info.height)

  return lumaAt(pixels, row * pixels.info.width + column)
}

/**
 * Samples the button icon luma as the pixel farthest from the fill inside the button rect.
 */
export function buttonIconLuma(params) {
  const { pixels, buttonRect, clipOrigin, dpr, fillLuma } = params
  const inset = ICON_SAMPLE_INSET_CSS * dpr
  const left = clampIndex(
    Math.round((buttonRect.left - clipOrigin.x) * dpr + inset),
    pixels.info.width,
  )
  const right = clampIndex(
    Math.round((buttonRect.left + buttonRect.width - clipOrigin.x) * dpr - inset),
    pixels.info.width,
  )
  const top = clampIndex(
    Math.round((buttonRect.top - clipOrigin.y) * dpr + inset),
    pixels.info.height,
  )
  const bottom = clampIndex(
    Math.round((buttonRect.top + buttonRect.height - clipOrigin.y) * dpr - inset),
    pixels.info.height,
  )
  let bestLuma = fillLuma
  let bestDelta = 0

  for (let row = Math.min(top, bottom); row <= Math.max(top, bottom); row += 1) {
    for (let column = Math.min(left, right); column <= Math.max(left, right); column += 1) {
      const luma = lumaAt(pixels, row * pixels.info.width + column)
      const delta = Math.abs(luma - fillLuma)

      if (delta > bestDelta) {
        bestDelta = delta
        bestLuma = luma
      }
    }
  }

  return bestLuma
}

/**
 * Samples both the button fill luma and the icon luma for one state.
 */
export function buttonLevels(params) {
  const fill = buttonBackgroundLuma(params)
  const icon = buttonIconLuma({ ...params, fillLuma: fill })

  return { fill, icon }
}

/**
 * Builds a normalized icon alpha matte from `(luma - fill) / (icon - fill)`.
 */
export function alphaMatteFromPixels(pixels, levels) {
  const { fill, icon } = levels
  const span = icon - fill

  if (Math.abs(span) < 1) {
    throw new Error(`Icon luma ${String(icon)} is too close to fill luma ${String(fill)}`)
  }

  const total = pixels.info.width * pixels.info.height
  const alpha = new Float32Array(total)
  const mask = new Uint8Array(total)
  let count = 0
  let sumX = 0
  let sumY = 0

  for (let index = 0; index < total; index += 1) {
    const value = Math.min(1, Math.max(0, (lumaAt(pixels, index) - fill) / span))

    alpha[index] = value

    if (value >= ALPHA_MASK_THRESHOLD) {
      mask[index] = 1
      count += 1
      sumX += index % pixels.info.width
      sumY += Math.floor(index / pixels.info.width)
    }
  }

  return {
    alpha,
    mask,
    count,
    width: pixels.info.width,
    height: pixels.info.height,
    centroid: count === 0 ? null : { x: sumX / count, y: sumY / count },
  }
}

/**
 * Measures how far an icon matte moved between two states.
 */
export function compareAlphaMasks(rest, hover) {
  if (rest.width !== hover.width || rest.height !== hover.height) {
    throw new Error(
      `Icon mattes differ in size (rest ${String(rest.width)}x${String(rest.height)}, hover ${String(hover.width)}x${String(hover.height)})`,
    )
  }

  let differingAtHalf = 0
  let maxAlphaDelta = 0

  for (let index = 0; index < rest.alpha.length; index += 1) {
    const delta = Math.abs(rest.alpha[index] - hover.alpha[index])

    if (delta > maxAlphaDelta) {
      maxAlphaDelta = delta
    }

    if (rest.mask[index] !== hover.mask[index]) {
      differingAtHalf += 1
    }
  }

  const centroidShift =
    rest.centroid === null || hover.centroid === null
      ? null
      : Math.hypot(rest.centroid.x - hover.centroid.x, rest.centroid.y - hover.centroid.y)

  return { centroidShift, differingAtHalf, maxAlphaDelta }
}
