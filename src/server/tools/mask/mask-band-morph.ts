import 'server-only'

export interface LocalMorphParams {
  data: Uint8Array
  width: number
  height: number
  radius: number
  isGrow: boolean
}

interface FilterLineParams {
  input: Uint8Array
  output: Uint8Array
  start: number
  step: number
  length: number
  radius: number
  isGrow: boolean
}

interface FilterGridParams {
  input: Uint8Array
  output: Uint8Array
  width: number
  height: number
  radius: number
  isGrow: boolean
}

interface DistanceParams {
  core: Uint8Array
  width: number
  height: number
}

interface NeighborParams {
  core: Uint8Array
  distance: Float32Array
  width: number
  height: number
  x: number
  y: number
}

interface SmoothstepParams {
  value: number
}

const INFINITE = 1_000_000
const DIAGONAL = Math.SQRT2

interface WindowParams {
  prefix: Int32Array
  index: number
  radius: number
  length: number
  isGrow: boolean
}

function windowValue(params: WindowParams): number {
  const { prefix, index, radius, length, isGrow } = params
  const from = Math.max(0, index - radius)
  const to = Math.min(length, index + radius + 1)
  const count = (prefix[to] ?? 0) - (prefix[from] ?? 0)

  if (isGrow) {
    if (count > 0) {
      return 1
    }

    return 0
  }

  const isFull = from === index - radius && to === index + radius + 1

  if (isFull && count === radius * 2 + 1) {
    return 1
  }

  return 0
}

function filterLine(params: FilterLineParams): void {
  const { input, output, start, step, length, radius, isGrow } = params
  const prefix = new Int32Array(length + 1)

  for (let index = 0; index < length; index += 1) {
    prefix[index + 1] = (prefix[index] ?? 0) + (input[start + index * step] ?? 0)
  }

  for (let index = 0; index < length; index += 1) {
    output[start + index * step] = windowValue({ prefix, index, radius, length, isGrow })
  }
}

function filterRows(params: FilterGridParams): void {
  const { input, output, width, height, radius, isGrow } = params

  for (let y = 0; y < height; y += 1) {
    filterLine({ input, output, start: y * width, step: 1, length: width, radius, isGrow })
  }
}

function filterColumns(params: FilterGridParams): void {
  const { input, output, width, height, radius, isGrow } = params

  for (let x = 0; x < width; x += 1) {
    filterLine({ input, output, start: x, step: width, length: height, radius, isGrow })
  }
}

function morphLocal(params: LocalMorphParams): Uint8Array {
  const { data, width, height, radius, isGrow } = params

  if (radius <= 0) {
    return new Uint8Array(data)
  }

  const horizontal = new Uint8Array(width * height)
  const out = new Uint8Array(width * height)

  filterRows({ input: data, output: horizontal, width, height, radius, isGrow })
  filterColumns({ input: horizontal, output: out, width, height, radius, isGrow })

  return out
}

export function openBinary(params: LocalMorphParams): Uint8Array {
  const { data, width, height, radius } = params
  const eroded = morphLocal({ data, width, height, radius, isGrow: false })

  return morphLocal({ data: eroded, width, height, radius, isGrow: true })
}

/**
 * Core pixels left after an opening with the band radius, which preserves
 * thick regions and drops band-width or thinner content.
 */
export function thinCore(params: LocalMorphParams): Uint8Array {
  const { data, width, height, radius, isGrow } = params
  const eroded = morphLocal({ data, width, height, radius, isGrow })

  const opened = morphLocal({
    data: eroded,
    width,
    height,
    radius,
    isGrow: !isGrow,
  })

  const thin = new Uint8Array(width * height)

  for (const [index, value] of data.entries()) {
    if (value === 1 && (opened[index] ?? 0) === 0) {
      thin[index] = 1
    }
  }

  return thin
}

function forwardSide(params: NeighborParams): number {
  const { core, distance, width, x, y } = params

  if (y === 0) {
    return INFINITE
  }

  const index = y * width + x
  const up = (distance[index - width] ?? INFINITE) + 1

  if (x === 0) {
    return up
  }

  const upLeft = (distance[index - width - 1] ?? INFINITE) + DIAGONAL

  if (x + 1 >= width) {
    return Math.min(up, upLeft)
  }

  const upRight = (distance[index - width + 1] ?? INFINITE) + DIAGONAL

  void core

  return Math.min(up, upLeft, upRight)
}

function backwardSide(params: NeighborParams): number {
  const { distance, width, height, x, y } = params

  if (y + 1 >= height) {
    return INFINITE
  }

  const index = y * width + x
  const down = (distance[index + width] ?? INFINITE) + 1

  if (x === 0) {
    return down
  }

  const downLeft = (distance[index + width - 1] ?? INFINITE) + DIAGONAL

  if (x + 1 >= width) {
    return Math.min(down, downLeft)
  }

  const downRight = (distance[index + width + 1] ?? INFINITE) + DIAGONAL

  return Math.min(down, downLeft, downRight)
}

function forwardPixel(params: NeighborParams): number {
  const { core, distance, width, x, y } = params
  const index = y * width + x

  if ((core[index] ?? 0) === 0) {
    return 0
  }

  const left = x > 0 ? (distance[index - 1] ?? INFINITE) + 1 : INFINITE

  return Math.min(left, forwardSide(params))
}

function backwardPixel(params: NeighborParams): number {
  const { core, distance, width, x, y } = params
  const index = y * width + x

  if ((core[index] ?? 0) === 0) {
    return 0
  }

  const right = x + 1 < width ? (distance[index + 1] ?? INFINITE) + 1 : INFINITE

  return Math.min(right, backwardSide(params), distance[index] ?? INFINITE)
}

/**
 * Two-pass chamfer distance from every core pixel to the nearest non-core
 * pixel inside the cropped frame. Image borders do not count as edges.
 */
export function distanceTransform(params: DistanceParams): Float32Array {
  const { core, width, height } = params
  const distance = new Float32Array(width * height)

  for (let index = 0; index < distance.length; index += 1) {
    if ((core[index] ?? 0) === 1) {
      distance[index] = INFINITE
    }
  }

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      distance[y * width + x] = forwardPixel({ core, distance, width, height, x, y })
    }
  }

  for (let y = height - 1; y >= 0; y -= 1) {
    for (let x = width - 1; x >= 0; x -= 1) {
      distance[y * width + x] = backwardPixel({ core, distance, width, height, x, y })
    }
  }

  return distance
}

export function smoothstepValue(params: SmoothstepParams): number {
  const { value } = params
  const t = Math.max(0, Math.min(1, value))

  return Math.round(t * t * (3 - 2 * t) * 255)
}
