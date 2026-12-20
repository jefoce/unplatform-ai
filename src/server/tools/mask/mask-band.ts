import 'server-only'

import { isNil } from 'lodash-es'

import { MASK_BAND } from '@/core/constants'

import { distanceTransform, openBinary, smoothstepValue, thinCore } from './mask-band-morph'

export interface MaskBandPxParams {
  shortSide: number
  marginPx: number
}

export interface BandBounds {
  left: number
  top: number
  right: number
  bottom: number
}

export interface MaskBoundsParams {
  mask: Uint8Array
  width: number
  height: number
}

export interface BuildBandAlphaParams {
  core: Uint8Array
  content?: Uint8Array
  width: number
  height: number
  bandPx: number
}

interface CropParams {
  mask: Uint8Array
  width: number
  height: number
  bounds: BandBounds
}

interface LocalCrop {
  data: Uint8Array
  width: number
  height: number
}

interface ThinParams {
  base: LocalCrop
  content?: LocalCrop
  bandPx: number
}

interface PaddedCore {
  core: Uint8Array
  local: LocalCrop
  left: number
  top: number
}

interface PixelAlphaParams {
  distance: Float32Array
  thin: Uint8Array
  local: number
  distIndex: number
  bandPx: number
}

/**
 * Final smoothstep band width: five percent of the region short side, at
 * least 24 px and never wider than the safe margin or the short side.
 */
export function maskBandPx(params: MaskBandPxParams): number {
  const { shortSide, marginPx } = params

  if (shortSide <= 0 || marginPx <= 0) {
    return 0
  }

  const ratioPx = Math.round(shortSide * MASK_BAND.ratio)
  const withMin = Math.max(MASK_BAND.minPx, ratioPx)
  const cappedBySide = Math.min(shortSide, withMin)

  return Math.max(1, Math.min(Math.round(marginPx), cappedBySide))
}

export function nonZeroBounds(params: MaskBoundsParams): BandBounds | null {
  const { mask, width, height } = params
  let left = width
  let top = height
  let right = -1
  let bottom = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((mask[y * width + x] ?? 0) === 0) {
        continue
      }

      left = Math.min(left, x)
      top = Math.min(top, y)
      right = Math.max(right, x)
      bottom = Math.max(bottom, y)
    }
  }

  if (right < 0) {
    return null
  }

  return { left, top, right, bottom }
}

function cropLocal(params: CropParams): LocalCrop {
  const { mask, width, bounds } = params
  const cropWidth = bounds.right - bounds.left + 1
  const cropHeight = bounds.bottom - bounds.top + 1
  const data = new Uint8Array(cropWidth * cropHeight)

  for (let y = 0; y < cropHeight; y += 1) {
    for (let x = 0; x < cropWidth; x += 1) {
      data[y * cropWidth + x] = mask[(bounds.top + y) * width + bounds.left + x] ?? 0
    }
  }

  return { data, width: cropWidth, height: cropHeight }
}

function hasAny(mask: Uint8Array): boolean {
  for (const value of mask) {
    if (value === 1) {
      return true
    }
  }

  return false
}

function thinMask(params: ThinParams): Uint8Array {
  const { base, content, bandPx } = params

  if (isNil(content)) {
    return thinCore({
      data: base.data,
      width: base.width,
      height: base.height,
      radius: bandPx,
      isGrow: false,
    })
  }

  const openedContent = openBinary({
    data: content.data,
    width: content.width,
    height: content.height,
    radius: 1,
    isGrow: false,
  })

  const thick = openBinary({
    data: openedContent,
    width: content.width,
    height: content.height,
    radius: bandPx,
    isGrow: false,
  })

  if (hasAny(thick)) {
    return new Uint8Array(base.width * base.height)
  }

  return openedContent
}

function paddedCore(params: CropParams): PaddedCore {
  const { mask, width, height, bounds } = params
  const left = Math.max(0, bounds.left - 1)
  const top = Math.max(0, bounds.top - 1)
  const right = Math.min(width - 1, bounds.right + 1)
  const bottom = Math.min(height - 1, bounds.bottom + 1)
  const cropWidth = right - left + 1
  const cropHeight = bottom - top + 1
  const core = new Uint8Array(cropWidth * cropHeight)

  for (let y = bounds.top; y <= bounds.bottom; y += 1) {
    for (let x = bounds.left; x <= bounds.right; x += 1) {
      const toY = y - top
      const toX = x - left

      core[toY * cropWidth + toX] = mask[y * width + x] ?? 0
    }
  }

  return {
    core,
    local: { data: core, width: cropWidth, height: cropHeight },
    left,
    top,
  }
}

function pixelAlpha(params: PixelAlphaParams): number {
  const { distance, thin, local, distIndex, bandPx } = params

  if ((thin[local] ?? 0) === 1) {
    return 255
  }

  const dist = distance[distIndex] ?? 1_000_000

  if (bandPx <= 1) {
    if (dist > 1) {
      return 255
    }

    return 0
  }

  return smoothstepValue({ value: (dist - 1) / (bandPx - 1) })
}

/**
 * Smoothstep distance falloff inside the core, zero outside it. Pixels at the
 * image border keep full weight, and structures thinner than the band stay
 * opaque so the model content is not cut.
 */
export function buildBandAlpha(params: BuildBandAlphaParams): Uint8Array {
  const { core, content, width, height, bandPx } = params
  const bounds = nonZeroBounds({ mask: core, width, height })
  const out = new Uint8Array(width * height)

  if (isNil(bounds)) {
    return out
  }

  const band = Math.max(1, Math.round(bandPx))
  const base = cropLocal({ mask: core, width, height, bounds })
  let contentBase: LocalCrop | undefined

  if (!isNil(content)) {
    contentBase = cropLocal({ mask: content, width, height, bounds })
  }

  const thin = thinMask({ base, content: contentBase, bandPx: band })
  const padded = paddedCore({ mask: core, width, height, bounds })

  const distance = distanceTransform({
    core: padded.core,
    width: padded.local.width,
    height: padded.local.height,
  })

  for (let y = 0; y < base.height; y += 1) {
    const globalY = bounds.top + y

    for (let x = 0; x < base.width; x += 1) {
      const local = y * base.width + x

      if ((base.data[local] ?? 0) === 0) {
        continue
      }

      const globalX = bounds.left + x
      const distIndex = (globalY - padded.top) * padded.local.width + (globalX - padded.left)

      out[globalY * width + globalX] = pixelAlpha({
        distance,
        thin,
        local,
        distIndex,
        bandPx: band,
      })
    }
  }

  return out
}
