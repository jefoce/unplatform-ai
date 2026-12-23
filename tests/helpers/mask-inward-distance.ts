export interface InwardDistanceParams {
  alpha: Uint8Array
  width: number
  height: number
}

interface ZeroPoints {
  xs: Int32Array
  ys: Int32Array
  count: number
}

interface ZeroPointsParams {
  alpha: Uint8Array
  width: number
  height: number
}

interface NearestZeroParams {
  x: number
  y: number
  zeros: ZeroPoints
}

interface PixelDistanceParams {
  x: number
  y: number
  width: number
  height: number
  zeros: ZeroPoints
}

function collectZeros(params: ZeroPointsParams): ZeroPoints {
  const { alpha, width, height } = params
  const size = width * height
  const xs = new Int32Array(size)
  const ys = new Int32Array(size)
  let count = 0

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      if ((alpha[row + x] ?? 0) !== 0) {
        continue
      }

      xs[count] = x
      ys[count] = y
      count += 1
    }
  }

  return { xs, ys, count }
}

function borderDistanceSq(x: number, y: number, width: number, height: number): number {
  const left = x + 1
  const right = width - x
  const top = y + 1
  const bottom = height - y

  return Math.min(left * left, right * right, top * top, bottom * bottom)
}

function nearestZeroSq(params: NearestZeroParams): number {
  const { x, y, zeros } = params
  let best = Number.POSITIVE_INFINITY

  for (let index = 0; index < zeros.count; index += 1) {
    const dx = x - (zeros.xs[index] ?? 0)
    const dy = y - (zeros.ys[index] ?? 0)
    const distance = dx * dx + dy * dy

    best = Math.min(best, distance)
  }

  return best
}

function pixelDistanceSq(params: PixelDistanceParams): number {
  const { x, y, width, height, zeros } = params
  const border = borderDistanceSq(x, y, width, height)
  const zero = nearestZeroSq({ x, y, zeros })

  return Math.min(border, zero)
}

/**
 * Exact inward Euclidean distance to the nearest alpha zero or image border.
 */
export function maskInwardDistances(params: InwardDistanceParams): Float64Array {
  const { alpha, width, height } = params
  const zeros = collectZeros({ alpha, width, height })
  const distances = new Float64Array(width * height)

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      const index = row + x

      if ((alpha[index] ?? 0) === 0) {
        continue
      }

      distances[index] = Math.sqrt(pixelDistanceSq({ x, y, width, height, zeros }))
    }
  }

  return distances
}
