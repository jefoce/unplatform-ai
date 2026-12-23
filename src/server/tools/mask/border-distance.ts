import 'server-only'

export interface SupportBox {
  left: number
  top: number
  width: number
  height: number
}

interface SupportBoxParams {
  alpha: Uint8Array
  width: number
  height: number
}

interface PaddedMaskParams {
  alpha: Uint8Array
  imageWidth: number
  imageHeight: number
  box: SupportBox
}

interface DistanceRowParams {
  source: Float64Array
  count: number
  out: Float64Array
  envelope: Int32Array
  breaks: Float64Array
}

interface RowIntersectionParams {
  source: Float64Array
  q: number
  p: number
}

interface ScanColumnParams {
  mask: Uint8Array
  vertical: Float64Array
  width: number
  height: number
  x: number
}

interface VerticalDistancesParams {
  mask: Uint8Array
  width: number
  height: number
}

export interface MaskBorderDistancesParams {
  alpha: Uint8Array
  width: number
  height: number
  box: SupportBox
}

const DISTANCE_INFINITE = 1e12

/**
 * Crops the alpha support and pads it with a zero ring, copying the edge pixel
 * on sides that touch the photo edge so the photo border is not a mask edge.
 */
interface PaddingCopyParams {
  mask: Uint8Array
  width: number
  height: number
  box: SupportBox
  imageWidth: number
  imageHeight: number
}

function copySidePadding(params: PaddingCopyParams): void {
  const { mask, width, height, box, imageWidth } = params

  if (box.left === 0) {
    for (let y = 1; y <= height - 2; y += 1) {
      mask[y * width] = mask[y * width + 1] ?? 0
    }
  }

  if (box.left + box.width === imageWidth) {
    for (let y = 1; y <= height - 2; y += 1) {
      mask[y * width + width - 1] = mask[y * width + width - 2] ?? 0
    }
  }
}

function copyRowPadding(params: PaddingCopyParams): void {
  const { mask, width, height, box, imageHeight } = params

  if (box.top === 0) {
    for (let x = 0; x < width; x += 1) {
      mask[x] = mask[width + x] ?? 0
    }
  }

  if (box.top + box.height === imageHeight) {
    for (let x = 0; x < width; x += 1) {
      mask[(height - 1) * width + x] = mask[(height - 2) * width + x] ?? 0
    }
  }
}

function paddedMask(params: PaddedMaskParams): Uint8Array {
  const { alpha, imageWidth, imageHeight, box } = params
  const width = box.width + 2
  const height = box.height + 2
  const mask = new Uint8Array(width * height)

  for (let y = 0; y < box.height; y += 1) {
    const from = (box.top + y) * imageWidth + box.left
    const to = (y + 1) * width + 1

    for (let x = 0; x < box.width; x += 1) {
      if ((alpha[from + x] ?? 0) > 0) {
        mask[to + x] = 1
      }
    }
  }

  const copyParams = { mask, width, height, box, imageWidth, imageHeight }

  copySidePadding(copyParams)
  copyRowPadding(copyParams)

  return mask
}

function rowIntersection(params: RowIntersectionParams): number {
  const { source, q, p } = params
  const qTerm = (source[q] ?? 0) + q * q
  const pTerm = (source[p] ?? 0) + p * p

  return (qTerm - pTerm) / (2 * q - 2 * p)
}

function buildEnvelope(params: DistanceRowParams): void {
  const { source, count, envelope, breaks } = params
  let top = 0

  envelope[0] = 0
  breaks[0] = Number.NEGATIVE_INFINITY
  breaks[1] = Number.POSITIVE_INFINITY

  for (let q = 1; q < count; q += 1) {
    let p = envelope[top] ?? 0
    let start = rowIntersection({ source, q, p })

    while (start <= (breaks[top] ?? Number.NEGATIVE_INFINITY)) {
      top -= 1
      p = envelope[top] ?? 0
      start = rowIntersection({ source, q, p })
    }

    top += 1
    envelope[top] = q
    breaks[top] = start
    breaks[top + 1] = Number.POSITIVE_INFINITY
  }
}

function fillRowDistances(params: DistanceRowParams): void {
  const { source, count, out, envelope, breaks } = params
  let top = 0

  for (let q = 0; q < count; q += 1) {
    while ((breaks[top + 1] ?? Number.POSITIVE_INFINITY) < q) {
      top += 1
    }

    const origin = envelope[top] ?? 0
    const dx = q - origin

    out[q] = dx * dx + (source[origin] ?? 0)
  }
}

/**
 * Exact squared Euclidean distance transform of one row by lower envelope.
 */
function distanceRow(params: DistanceRowParams): void {
  buildEnvelope(params)
  fillRowDistances(params)
}

function scanColumnDown(params: ScanColumnParams): void {
  const { mask, vertical, width, height, x } = params
  let last = -1

  for (let y = 0; y < height; y += 1) {
    const index = y * width + x

    if ((mask[index] ?? 0) === 0) {
      last = y
    }

    if (last < 0) {
      vertical[index] = DISTANCE_INFINITE

      continue
    }

    const distance = y - last

    vertical[index] = distance * distance
  }
}

function scanColumnUp(params: ScanColumnParams): void {
  const { mask, vertical, width, height, x } = params
  let last = -1

  for (let y = height - 1; y >= 0; y -= 1) {
    const index = y * width + x

    if ((mask[index] ?? 0) === 0) {
      last = y
    }

    if (last < 0) {
      continue
    }

    const distance = last - y
    const squared = distance * distance
    const current = vertical[index] ?? DISTANCE_INFINITE

    if (squared < current) {
      vertical[index] = squared
    }
  }
}

function verticalDistances(params: VerticalDistancesParams): Float64Array {
  const { mask, width, height } = params
  const vertical = new Float64Array(width * height)

  for (let x = 0; x < width; x += 1) {
    scanColumnDown({ mask, vertical, width, height, x })
    scanColumnUp({ mask, vertical, width, height, x })
  }

  return vertical
}

/**
 * Bounding box of the alpha support, null when every pixel is transparent.
 */
export function alphaSupportBox(params: SupportBoxParams): SupportBox | null {
  const { alpha, width, height } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    const row = y * width

    for (let x = 0; x < width; x += 1) {
      if ((alpha[row + x] ?? 0) === 0) {
        continue
      }

      left = Math.min(left, x)
      right = Math.max(right, x)
      top = Math.min(top, y)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, width: right - left + 1, height: bottom - top + 1 }
}

export function maskBorderDistances(params: MaskBorderDistancesParams): Float64Array {
  const { alpha, width, height, box } = params
  const mask = paddedMask({ alpha, imageWidth: width, imageHeight: height, box })
  const paddedWidth = box.width + 2
  const paddedHeight = box.height + 2
  const vertical = verticalDistances({ mask, width: paddedWidth, height: paddedHeight })
  const rowSource = new Float64Array(paddedWidth)
  const rowDistance = new Float64Array(paddedWidth)
  const envelope = new Int32Array(paddedWidth)
  const breaks = new Float64Array(paddedWidth + 1)
  const out = new Float64Array(box.width * box.height)

  const work: DistanceRowParams = {
    source: rowSource,
    count: paddedWidth,
    out: rowDistance,
    envelope,
    breaks,
  }

  for (let y = 0; y < box.height; y += 1) {
    const rowStart = (y + 1) * paddedWidth

    for (let x = 0; x < paddedWidth; x += 1) {
      rowSource[x] = vertical[rowStart + x] ?? 0
    }

    distanceRow(work)

    for (let x = 0; x < box.width; x += 1) {
      const alphaIndex = (box.top + y) * width + box.left + x

      if ((alpha[alphaIndex] ?? 0) === 0) {
        continue
      }

      out[y * box.width + x] = Math.sqrt(rowDistance[x + 1] ?? 0)
    }
  }

  return out
}
