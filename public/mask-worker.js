const MAX_GROW_PX = 32
const MAX_FEATHER_PX = 32

function radiusOf(px, max) {
  if (!Number.isFinite(px) || px <= 0) {
    return 0
  }

  return Math.min(Math.floor(px), max)
}

function offsetsFor(radius) {
  const offsets = []
  const limit = radius * radius

  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      if (dx * dx + dy * dy <= limit) {
        offsets.push([dx, dy])
      }
    }
  }

  return offsets
}

function morph(params) {
  const { mask, width, height, radius, isGrow } = params
  const offsets = offsetsFor(radius)
  const output = new Uint8Array(mask.length)

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let best = isGrow ? 0 : 255

      for (const [dx, dy] of offsets) {
        const sampleX = x + dx
        const sampleY = y + dy

        if (sampleX < 0 || sampleY < 0 || sampleX >= width || sampleY >= height) {
          continue
        }

        const value = mask[sampleY * width + sampleX]

        best = isGrow ? Math.max(best, value) : Math.min(best, value)
      }

      output[y * width + x] = best
    }
  }

  return output
}

function blurLine(params) {
  const { source, output, start, step, length, radius } = params
  const window = radius * 2 + 1

  for (let index = 0; index < length; index += 1) {
    let sum = 0

    for (let offset = -radius; offset <= radius; offset += 1) {
      const sample = Math.min(Math.max(index + offset, 0), length - 1)

      sum += source[start + sample * step]
    }

    output[start + index * step] = sum / window
  }
}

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

function feather(params) {
  const { mask, width, height, radius } = params

  if (radius === 0) {
    return new Uint8Array(mask)
  }

  const source = Float32Array.from(mask)
  const horizontal = blurPass({ source, width, height, radius, isHorizontal: true })
  const vertical = blurPass({ source: horizontal, width, height, radius, isHorizontal: false })

  return Uint8Array.from(vertical, (value) => {
    return Math.round(Math.min(Math.max(value, 0), 255))
  })
}

function stamp(params) {
  const { mask, width, height, alpha, side, radius, points, isErase } = params

  for (const point of points) {
    const left = Math.round(point[0] - radius)
    const top = Math.round(point[1] - radius)
    const startY = Math.max(0, top)
    const endY = Math.min(height, top + side)
    const startX = Math.max(0, left)
    const endX = Math.min(width, left + side)

    for (let y = startY; y < endY; y += 1) {
      const stampRow = (y - top) * side - left
      const maskRow = y * width

      for (let x = startX; x < endX; x += 1) {
        const value = alpha[stampRow + x]

        if (value === 0) {
          continue
        }

        const index = maskRow + x
        const current = mask[index]

        if (isErase) {
          mask[index] = Math.round((current * (255 - value)) / 255)

          continue
        }

        mask[index] = Math.round(current + ((255 - current) * value) / 255)
      }
    }
  }

  return mask
}

function run(data) {
  const mask = new Uint8Array(data.mask)

  if (data.operation === 'stamp') {
    return stamp({
      mask,
      width: data.width,
      height: data.height,
      alpha: new Uint8Array(data.alpha),
      side: data.side,
      radius: data.radius,
      points: data.points,
      isErase: data.isErase,
    })
  }

  const radius = radiusOf(data.px, data.operation === 'feather' ? MAX_FEATHER_PX : MAX_GROW_PX)

  if (data.operation === 'feather') {
    return feather({ mask, width: data.width, height: data.height, radius })
  }

  return morph({
    mask,
    width: data.width,
    height: data.height,
    radius,
    isGrow: data.operation === 'grow',
  })
}

self.onmessage = (event) => {
  const data = event.data

  try {
    const output = run(data)

    self.postMessage({ ok: true, id: data.id, mask: output.buffer }, [output.buffer])
  } catch (error) {
    self.postMessage({ ok: false, id: data.id, error: String(error) })
  }
}
