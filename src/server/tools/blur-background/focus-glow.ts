import 'server-only'

const MAX_ALPHA = 160
const BLUR_RADIUS = 2
const BLUR_SPAN = BLUR_RADIUS * 2 + 1

interface GlowInput {
  band: Uint8Array
  width: number
  height: number
}

interface PassParams {
  source: Float32Array
  width: number
  height: number
}

interface RowParams {
  source: Float32Array
  out: Float32Array
  row: number
  width: number
}

interface ColumnParams {
  source: Float32Array
  out: Float32Array
  column: number
  width: number
  height: number
}

interface EdgeProbe {
  band: Uint8Array
  width: number
  height: number
  index: number
}

function isBorderIndex(probe: EdgeProbe): boolean {
  const { width, height, index } = probe
  const x = index % width
  const y = (index - x) / width

  return x === 0 || y === 0 || x === width - 1 || y === height - 1
}

function isBandEdge(probe: EdgeProbe): boolean {
  const { band, width, index } = probe

  if (band[index] === 0) {
    return false
  }

  if (isBorderIndex(probe)) {
    return true
  }

  return (
    band[index - 1] === 0 ||
    band[index + 1] === 0 ||
    band[index - width] === 0 ||
    band[index + width] === 0
  )
}

function edgeMask(input: GlowInput): Float32Array {
  const { band, width, height } = input
  const edge = new Float32Array(width * height)

  for (let index = 0; index < edge.length; index += 1) {
    if (isBandEdge({ band, width, height, index })) {
      edge[index] = 1
    }
  }

  return edge
}

function blurRow(params: RowParams): void {
  const { source, out, row, width } = params
  const base = row * width
  let sum = 0

  for (let offset = 0; offset < BLUR_SPAN; offset += 1) {
    const x = offset - BLUR_RADIUS

    if (x >= 0 && x < width) {
      sum += source[base + x] ?? 0
    }
  }

  for (let x = 0; x < width; x += 1) {
    out[base + x] = sum / BLUR_SPAN

    const addX = x + BLUR_RADIUS + 1
    const removeX = x - BLUR_RADIUS

    if (addX < width) {
      sum += source[base + addX] ?? 0
    }

    if (removeX >= 0) {
      sum -= source[base + removeX] ?? 0
    }
  }
}

function blurColumn(params: ColumnParams): void {
  const { source, out, column, width, height } = params
  let sum = 0

  for (let offset = 0; offset < BLUR_SPAN; offset += 1) {
    const y = offset - BLUR_RADIUS

    if (y >= 0 && y < height) {
      sum += source[y * width + column] ?? 0
    }
  }

  for (let y = 0; y < height; y += 1) {
    out[y * width + column] = sum / BLUR_SPAN

    const addY = y + BLUR_RADIUS + 1
    const removeY = y - BLUR_RADIUS

    if (addY < height) {
      sum += source[addY * width + column] ?? 0
    }

    if (removeY >= 0) {
      sum -= source[removeY * width + column] ?? 0
    }
  }
}

function blurHorizontal(params: PassParams): Float32Array {
  const { source, width, height } = params
  const out = new Float32Array(width * height)

  for (let row = 0; row < height; row += 1) {
    blurRow({ source, out, row, width })
  }

  return out
}

function blurVertical(params: PassParams): Float32Array {
  const { source, width, height } = params
  const out = new Float32Array(source.length)

  for (let column = 0; column < width; column += 1) {
    blurColumn({ source, out, column, width, height })
  }

  return out
}

function normalizeGlow(glow: Float32Array): Uint8Array {
  let peak = 0
  const alpha = new Uint8Array(glow.length)

  for (const value of glow) {
    peak = Math.max(peak, value)
  }

  if (peak <= 0) {
    return alpha
  }

  for (let index = 0; index < alpha.length; index += 1) {
    alpha[index] = Math.round(((glow[index] ?? 0) / peak) * MAX_ALPHA)
  }

  return alpha
}

/**
 * Soft alpha ring along the outer edge of the band mask.
 */
export function bandGlowAlpha(input: GlowInput): Uint8Array {
  const { width, height } = input
  const horizontal = blurHorizontal({ source: edgeMask(input), width, height })

  return normalizeGlow(blurVertical({ source: horizontal, width, height }))
}
