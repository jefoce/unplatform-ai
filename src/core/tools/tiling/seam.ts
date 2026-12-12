import type { TileRect, TileSpan } from './tile-plan'

export interface PixelBuffer {
  width: number
  height: number
  channels: 3 | 4
  data: Uint8ClampedArray
}

export interface WeightedTile {
  buffer: PixelBuffer
  dest: TileRect
  weightsX: Float32Array
  weightsY: Float32Array
}

export interface BlendParams {
  width: number
  height: number
  channels: 3 | 4
  tiles: WeightedTile[]
}

interface BlendAccumulator {
  width: number
  channels: 3 | 4
  sums: Float32Array
  totals: Float32Array
}

/**
 * Feather weights along one axis, already scaled to the output.
 * Neighbouring ramps are complementary, so their sum is 1 at every pixel.
 */
export function axisWeights(span: TileSpan, scale: number): Float32Array {
  const length = span.length * scale
  const left = span.before * scale
  const right = span.after * scale
  const weights = new Float32Array(length)

  for (let index = 0; index < length; index += 1) {
    let weight = 1

    if (left > 0 && index < left) {
      weight = index / left
    }

    if (right > 0) {
      const fade = (length - index) / right

      if (fade < weight) {
        weight = fade
      }
    }

    weights[index] = weight
  }

  return weights
}

interface BoundsCheck {
  tile: WeightedTile
  width: number
  height: number
}

function assertTileInBounds(params: BoundsCheck): void {
  const { tile, width, height } = params
  const { dest, buffer } = tile

  if (dest.x < 0 || dest.y < 0 || dest.x + dest.width > width || dest.y + dest.height > height) {
    throw new RangeError('Tile destination falls outside the output image')
  }

  if (buffer.width !== dest.width || buffer.height !== dest.height) {
    throw new RangeError('Tile buffer does not match its destination rect')
  }

  if (tile.weightsX.length !== dest.width || tile.weightsY.length !== dest.height) {
    throw new RangeError('Tile weights do not match its destination rect')
  }
}

function accumulateTile(accumulator: BlendAccumulator, tile: WeightedTile): void {
  const { width, channels, sums, totals } = accumulator
  const { buffer, dest, weightsX, weightsY } = tile

  for (let y = 0; y < dest.height; y += 1) {
    const weightY = weightsY[y] ?? 0

    for (let x = 0; x < dest.width; x += 1) {
      const weight = (weightsX[x] ?? 0) * weightY
      const target = (dest.y + y) * width + dest.x + x
      const source = (y * buffer.width + x) * channels

      totals[target] = (totals[target] ?? 0) + weight

      for (let channel = 0; channel < channels; channel += 1) {
        const index = target * channels + channel

        sums[index] = (sums[index] ?? 0) + (buffer.data[source + channel] ?? 0) * weight
      }
    }
  }
}

function normalize(accumulator: BlendAccumulator, height: number): PixelBuffer {
  const { width, channels, sums, totals } = accumulator
  const data = new Uint8ClampedArray(width * height * channels)

  for (const [pixel, total_] of totals.entries()) {
    const total = total_ ?? 0

    if (total <= 0) {
      continue
    }

    for (let channel = 0; channel < channels; channel += 1) {
      const index = pixel * channels + channel

      data[index] = Math.round((sums[index] ?? 0) / total)
    }
  }

  return { width, height, channels, data }
}

export function blendTiles(params: BlendParams): PixelBuffer {
  const { width, height, channels, tiles } = params

  const accumulator: BlendAccumulator = {
    width,
    channels,
    sums: new Float32Array(width * height * channels),
    totals: new Float32Array(width * height),
  }

  for (const tile of tiles) {
    assertTileInBounds({ tile, width, height })
    accumulateTile(accumulator, tile)
  }

  return normalize(accumulator, height)
}
