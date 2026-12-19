// @ts-check

/**
 * @param {number} value
 * @param {number} min
 * @param {number} max
 * @returns {number}
 */
function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

/**
 * @param {number} px
 * @param {number} max
 * @returns {number}
 */
function radiusOf(px, max) {
  if (!Number.isFinite(px) || px <= 0) {
    return 0
  }

  return Math.min(Math.floor(px), max)
}

/**
 * @param {number} radius
 * @returns {{ dx: number, dy: number }[]}
 */
function circularOffsets(radius) {
  const offsets = []
  const limit = radius * radius

  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy <= limit) {
        offsets.push({ dx, dy })
      }
    }
  }

  return offsets
}

/**
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} sampleX
 * @param {number} sampleY
 * @returns {number}
 */
function maskSample(mask, width, height, sampleX, sampleY) {
  const isOutside = sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height

  return isOutside ? 0 : (mask[sampleY * width + sampleX] ?? 0)
}

/**
 * @param {Uint8Array} mask
 * @param {number} width
 * @param {number} height
 * @param {number} x
 * @param {number} y
 * @param {{ dx: number, dy: number }[]} offsets
 * @param {boolean} isGrow
 * @returns {number}
 */
function morphCell(mask, width, height, x, y, offsets, isGrow) {
  let best = isGrow ? 0 : 255

  for (const offset of offsets) {
    const value = maskSample(mask, width, height, x + offset.dx, y + offset.dy)

    best = isGrow ? Math.max(best, value) : Math.min(best, value)
  }

  return best
}

/**
 * @param {object} params
 * @param {Uint8Array} params.mask
 * @param {number} params.width
 * @param {number} params.height
 * @param {number} params.px
 * @param {boolean} params.isGrow
 * @param {number} params.maxPx
 * @returns {Uint8Array}
 */
function morph(params) {
  const { mask, width, height, isGrow, maxPx } = params

  if (mask.length !== width * height) {
    throw new RangeError('Mask buffer does not match its size')
  }

  const radius = radiusOf(params.px, maxPx)
  const offsets = circularOffsets(radius)
  const output = new Uint8Array(mask.length)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      output[y * width + x] = morphCell(mask, width, height, x, y, offsets, isGrow)
    }
  }

  return output
}

/**
 * @param {{ mask: Uint8Array, width: number, height: number, px: number, maxPx?: number }} params
 * @returns {Uint8Array}
 */
export function growMask(params) {
  return morph({ maxPx: 32, ...params, isGrow: true })
}

/**
 * @param {{ mask: Uint8Array, width: number, height: number, px: number, maxPx?: number }} params
 * @returns {Uint8Array}
 */
export function shrinkMask(params) {
  return morph({ maxPx: 32, ...params, isGrow: false })
}

/**
 * @param {object} params
 * @param {Float32Array} params.source
 * @param {Float32Array} params.output
 * @param {number} params.start
 * @param {number} params.step
 * @param {number} params.length
 * @param {number} params.radius
 * @returns {void}
 */
function blurLine(params) {
  const { source, output, start, step, length, radius } = params
  const window = radius * 2 + 1

  for (let index = 0; index < length; index += 1) {
    let sum = 0

    for (let offset = -radius; offset <= radius; offset += 1) {
      const sample = clamp(index + offset, 0, length - 1)

      sum += source[start + sample * step] ?? 0
    }

    output[start + index * step] = sum / window
  }
}

/**
 * @param {object} params
 * @param {Float32Array} params.source
 * @param {number} params.width
 * @param {number} params.height
 * @param {number} params.radius
 * @param {boolean} params.isHorizontal
 * @returns {Float32Array}
 */
function blurPass(params) {
  const { source, width, height, radius, isHorizontal } = params
  const output = new Float32Array(source.length)
  const lineCount = isHorizontal ? height : width
  const lineLength = isHorizontal ? width : height
  const lineStep = isHorizontal ? width : 1
  const sampleStep = isHorizontal ? 1 : width

  for (let line = 0; line < lineCount; line += 1) {
    blurLine({
      source,
      output,
      start: line * lineStep,
      step: sampleStep,
      length: lineLength,
      radius,
    })
  }

  return output
}

/**
 * A box blur with clamped border samples, so a flat mask stays flat.
 * @param {{ mask: Uint8Array, width: number, height: number, px: number, maxPx?: number }} params
 * @returns {Uint8Array}
 */
export function featherMask(params) {
  const { mask, width, height, maxPx = 32 } = params

  if (mask.length !== width * height) {
    throw new RangeError('Mask buffer does not match its size')
  }

  const radius = radiusOf(params.px, maxPx)

  if (radius === 0) {
    return new Uint8Array(mask)
  }

  const source = Float32Array.from(mask)
  const horizontal = blurPass({ source, width, height, radius, isHorizontal: true })
  const vertical = blurPass({ source: horizontal, width, height, radius, isHorizontal: false })

  return Uint8Array.from(vertical, (value) => {
    return Math.round(clamp(value, 0, 255))
  })
}

/**
 * @param {object} params
 * @param {Uint8Array} params.source
 * @param {number} params.start
 * @param {number} params.step
 * @param {number} params.inner
 * @param {number} params.window
 * @param {Uint8Array} params.forward
 * @returns {void}
 */
function fillForward(params) {
  const { source, start, step, inner, window, forward } = params
  let running = 0

  for (let index = 0; index < inner; index += 1) {
    const value = source[start + index * step] ?? 0

    running = Math.max(running, value)

    if (index % window === 0) {
      running = value
    }

    forward[index] = running
  }
}

/**
 * @param {object} params
 * @param {Uint8Array} params.source
 * @param {number} params.start
 * @param {number} params.step
 * @param {number} params.inner
 * @param {number} params.window
 * @param {Uint8Array} params.backward
 * @returns {void}
 */
function fillBackward(params) {
  const { source, start, step, inner, backward } = params
  let running = 0

  for (let index = inner - 1; index >= 0; index -= 1) {
    const value = source[start + index * step] ?? 0

    running = Math.max(running, value)

    if (index === inner - 1 || (index + 1) % params.window === 0) {
      running = value
    }

    backward[index] = running
  }
}

/**
 * @param {Uint8Array} source
 * @param {number} width
 * @param {number} height
 * @param {number} radius
 * @param {boolean} isHorizontal
 * @returns {Uint8Array}
 */
function slidingMax(source, width, height, radius, isHorizontal) {
  const output = new Uint8Array(source.length)
  const outer = isHorizontal ? height : width
  const inner = isHorizontal ? width : height
  const step = isHorizontal ? 1 : width
  const lineStep = isHorizontal ? width : 1
  const window = radius * 2 + 1

  for (let line = 0; line < outer; line += 1) {
    const start = line * lineStep
    const forward = new Uint8Array(inner)
    const backward = new Uint8Array(inner)

    fillForward({ source, start, step, inner, window, forward })
    fillBackward({ source, start, step, inner, window, backward })

    for (let index = 0; index < inner; index += 1) {
      const left = Math.max(0, index - radius)
      const right = Math.min(inner - 1, index + radius)

      output[start + index * step] = Math.max(backward[left] ?? 0, forward[right] ?? 0)
    }
  }

  return output
}

/**
 * Square dilation, separable and linear in the radius.
 * @param {{ mask: Uint8Array, width: number, height: number, radius: number }} params
 * @returns {Uint8Array}
 */
export function dilateMask(params) {
  const { mask, width, height, radius } = params
  const horizontal = slidingMax(mask, width, height, radius, true)

  return slidingMax(horizontal, width, height, radius, false)
}
