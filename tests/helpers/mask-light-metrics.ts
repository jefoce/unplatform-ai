import type { RgbaPixels } from '@/server/tools/mask/pixels'

import { lightReachSize } from './mask-light-rule'
import { inside, maskDistance, type Rect, type SceneComposite } from './mask-light-scene'

interface SpanStepParams {
  data: Buffer
  width: number
  y: number
  xStart: number
  xEnd: number
  span: number
}

interface ChannelDiffParams {
  composite: SceneComposite
  source: RgbaPixels
  x: number
  y: number
  channel: number
}

interface RingTintParams {
  composite: SceneComposite
  source: RgbaPixels
  mask: Rect
  object: Rect
  limit: number
}

interface RingPixelParams {
  composite: SceneComposite
  source: RgbaPixels
  mask: Rect
  object: Rect
  x: number
  y: number
}

interface SpreadParams {
  composite: SceneComposite
  source: RgbaPixels
  finalAlpha: Uint8Array
  mask: Rect
  marginPx: number
}

interface BorderLineParams {
  data: Buffer
  width: number
  yStart: number
  yEnd: number
}

export function maxSpanStep(params: SpanStepParams): number {
  const { data, width, y, xStart, xEnd, span } = params
  let max = 0

  for (let x = Math.max(0, xStart); x + span < xEnd; x += 1) {
    for (const channel of [0, 1, 2]) {
      const first = data[(y * width + x) * 4 + channel] ?? 0
      const second = data[(y * width + x + span) * 4 + channel] ?? 0

      max = Math.max(max, Math.abs(second - first))
    }
  }

  return max
}

function channelDiff(params: ChannelDiffParams): number {
  const { composite, source, x, y, channel } = params
  const offset = (y * composite.width + x) * 4 + channel

  return (composite.data[offset] ?? 0) - (source.data[offset] ?? 0)
}

function isSamePixel(params: {
  composite: SceneComposite
  source: RgbaPixels
  x: number
  y: number
}): boolean {
  for (const channel of [0, 1, 2]) {
    if (channelDiff({ ...params, channel }) !== 0) {
      return false
    }
  }

  return true
}

function ringPixelTint(params: RingPixelParams): number {
  const { composite, source, mask, object, x, y } = params

  if (inside(object, x, y) || x < mask.x + mask.width) {
    return 0
  }

  const red = channelDiff({ composite, source, x, y, channel: 0 })
  const green = channelDiff({ composite, source, x, y, channel: 1 })
  const blue = channelDiff({ composite, source, x, y, channel: 2 })

  return Math.max(Math.abs(red - green), Math.abs(red - blue))
}

export function maxRingTint(params: RingTintParams): number {
  const { composite, source, mask, object, limit } = params
  let max = 0

  for (let y = object.y - limit; y < object.y + object.height + limit; y += 1) {
    for (let x = object.x; x < object.x + object.width + limit; x += 1) {
      max = Math.max(max, ringPixelTint({ composite, source, mask, object, x, y }))
    }
  }

  return max
}

export function countSpreadOutsideRegion(params: SpreadParams): number {
  const { composite, source, finalAlpha, mask, marginPx } = params

  const reach = lightReachSize({
    maskWidth: mask.width,
    maskHeight: mask.height,
    width: composite.width,
    height: composite.height,
  })

  let changed = 0

  for (const [index, value] of finalAlpha.entries()) {
    if (value !== 0) {
      continue
    }

    const x = index % composite.width
    const y = (index - x) / composite.width

    if (maskDistance({ mask, x, y }) > marginPx + reach) {
      continue
    }

    if (!isSamePixel({ composite, source, x, y })) {
      changed += 1
    }
  }

  return changed
}

export function maxBorderLine(params: BorderLineParams): number {
  const { data, width, yStart, yEnd } = params
  let max = 0

  for (let y = yStart; y < yEnd; y += 1) {
    for (const channel of [0, 1, 2]) {
      const last = data[(y * width + width - 1) * 4 + channel] ?? 0
      const previous = data[(y * width + width - 2) * 4 + channel] ?? 0

      max = Math.max(max, Math.abs(last - previous))
    }
  }

  return max
}
