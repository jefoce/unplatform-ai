import 'server-only'

import { isEmpty } from 'lodash-es'

import { blurBuffer, clampByte, mixComponent, mixCopyAt } from './blur-render'

/**
 * Pixels the subject edge spreads into the background.
 */
const SUBJECT_FEATHER_PX = 2

interface FeatherMaskParams {
  mask: Float32Array
  width: number
  height: number
}

interface BoxPassParams {
  source: Float32Array
  width: number
  height: number
  radius: number
  isVertical: boolean
}

interface TapParams {
  source: Float32Array
  width: number
  line: number
  at: number
  isVertical: boolean
}

function tapValue(params: TapParams): number {
  const { source, width, line, at, isVertical } = params

  if (isVertical) {
    return source[at * width + line] ?? 0
  }

  return source[line * width + at] ?? 0
}

interface WindowMeanParams {
  source: Float32Array
  width: number
  line: number
  step: number
  lineLength: number
  radius: number
  isVertical: boolean
}

/**
 * Mean over a window clamped to the line.
 */
function windowMean(params: WindowMeanParams): number {
  const { source, width, line, step, lineLength, radius, isVertical } = params
  const start = Math.max(0, step - radius)
  const end = Math.min(lineLength - 1, step + radius)
  let sum = 0
  let count = 0

  for (let at = start; at <= end; at += 1) {
    sum += tapValue({ source, width, line, at, isVertical })
    count += 1
  }

  if (count === 0) {
    return 0
  }

  return sum / count
}

/**
 * Mean over a clamped window, one tap per pixel on its own line.
 */
function boxPass(params: BoxPassParams): Float32Array {
  const { source, width, height, radius, isVertical } = params
  const out = new Float32Array(source.length)
  const lineCount = isVertical ? width : height
  const lineLength = isVertical ? height : width

  for (let line = 0; line < lineCount; line += 1) {
    for (let step = 0; step < lineLength; step += 1) {
      const index = isVertical ? step * width + line : line * width + step

      out[index] = windowMean({ source, width, line, step, lineLength, radius, isVertical })
    }
  }

  return out
}

/**
 * A subject mask whose edge fades across two pixels.
 */
export function featherMask(params: FeatherMaskParams): Float32Array {
  const { mask, width, height } = params

  const horizontal = boxPass({
    source: mask,
    width,
    height,
    radius: SUBJECT_FEATHER_PX,
    isVertical: false,
  })

  return boxPass({
    source: horizontal,
    width,
    height,
    radius: SUBJECT_FEATHER_PX,
    isVertical: true,
  })
}

/**
 * Median depth of the pixels the subject covers.
 */
export function subjectFocusDepth(depth: Float32Array, subject: Float32Array): number {
  const values: number[] = []

  for (const [index, value] of depth.entries()) {
    if ((subject[index] ?? 0) >= 0.5) {
      values.push(value)
    }
  }

  if (isEmpty(values)) {
    return 0
  }

  values.sort((left, right) => {
    return left - right
  })

  return values[Math.floor((values.length - 1) / 2)] ?? 0
}

interface BackgroundParams {
  rgb: Buffer
  feather: Float32Array
  count: number
}

interface Background {
  premul: Buffer
  weight: Buffer
}

/**
 * Source colors premultiplied by the background weight, so the subject does not
 * bleed into the blur.
 */
function backgroundOf(params: BackgroundParams): Background {
  const { rgb, feather, count } = params
  const premul = Buffer.alloc(count * 3)
  const weight = Buffer.alloc(count)

  for (let index = 0; index < count; index += 1) {
    const keep = 1 - (feather[index] ?? 0)

    premul[index * 3] = clampByte((rgb[index * 3] ?? 0) * keep)
    premul[index * 3 + 1] = clampByte((rgb[index * 3 + 1] ?? 0) * keep)
    premul[index * 3 + 2] = clampByte((rgb[index * 3 + 2] ?? 0) * keep)
    weight[index] = clampByte(255 * keep)
  }

  return { premul, weight }
}

interface NormalizedLayerParams {
  background: Background
  width: number
  height: number
  sigma: number
  count: number
}

async function normalizedLayer(params: NormalizedLayerParams): Promise<Buffer> {
  const { background, width, height, sigma, count } = params

  const [premul, weight] = await Promise.all([
    blurBuffer({ data: background.premul, width, height, channels: 3, sigma }),
    blurBuffer({ data: background.weight, width, height, channels: 1, sigma }),
  ])

  const out = Buffer.alloc(count * 3)

  for (let index = 0; index < count; index += 1) {
    const cover = weight[index] ?? 0

    if (cover === 0) {
      continue
    }

    for (const channel of [0, 1, 2]) {
      out[index * 3 + channel] = clampByte(((premul[index * 3 + channel] ?? 0) * 255) / cover)
    }
  }

  return out
}

interface PortraitLayerParams {
  rgb: Buffer
  feather: Float32Array
  width: number
  height: number
  copies: number
  maxRadius: number
}

async function portraitLayers(params: PortraitLayerParams): Promise<Buffer[]> {
  const { rgb, feather, width, height, copies, maxRadius } = params
  const count = width * height
  const background = backgroundOf({ rgb, feather, count })

  return Promise.all(
    Array.from({ length: copies }, (_, k) => {
      const radius = (maxRadius * k) / (copies - 1)

      return normalizedLayer({ background, width, height, sigma: radius / 2, count })
    }),
  )
}

interface PortraitPixelsParams {
  source: Buffer
  rgb: Buffer
  width: number
  height: number
  copies: number
  maxRadius: number
  feather: Float32Array
  radii: Float32Array
}

/**
 * Normalized convolution per layer, then the sharp subject over the blur.
 */
export async function portraitPixels(params: PortraitPixelsParams): Promise<Buffer> {
  const { source, rgb, width, height, copies, maxRadius, feather, radii } = params
  const layers = await portraitLayers({ rgb, feather, width, height, copies, maxRadius })
  const out = Buffer.alloc(width * height * 4)

  for (let index = 0; index < width * height; index += 1) {
    const weight = 1 - (feather[index] ?? 0)
    const position = ((radii[index] ?? 0) / maxRadius) * (copies - 1)
    const pixel = mixCopyAt({ copies: layers, fallback: rgb, index, position })

    out[index * 4] = mixComponent({ lower: rgb[index * 3] ?? 0, upper: pixel[0], frac: weight })

    out[index * 4 + 1] = mixComponent({
      lower: rgb[index * 3 + 1] ?? 0,
      upper: pixel[1],
      frac: weight,
    })

    out[index * 4 + 2] = mixComponent({
      lower: rgb[index * 3 + 2] ?? 0,
      upper: pixel[2],
      frac: weight,
    })

    out[index * 4 + 3] = source[index * 4 + 3] ?? 255
  }

  return out
}
