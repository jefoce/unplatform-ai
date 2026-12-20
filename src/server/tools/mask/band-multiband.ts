import 'server-only'

import { clamp, isNil } from 'lodash-es'

import {
  type BandBlendParams,
  bandBounds,
  cropPixels,
  cropRect,
  directComposite,
  isBandValue,
  type PixelBounds,
} from './band-blend'
import type { RgbaPixels } from './pixels'
import { blendLaplacians, weightPlane } from './pyramid-blend'
import { gaussianPyramid, levelsFor, type Plane } from './pyramid-planes'

interface CropAlphaParams {
  alpha: Uint8Array
  sourceWidth: number
  rect: PixelBounds
}

function cropAlpha(params: CropAlphaParams): Uint8Array {
  const { alpha, sourceWidth, rect } = params
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top
  const out = new Uint8Array(width * height)

  for (let y = 0; y < height; y += 1) {
    const from = (rect.top + y) * sourceWidth + rect.left

    out.set(alpha.subarray(from, from + width), y * width)
  }

  return out
}

interface BlendedCropParams {
  source: RgbaPixels
  model: RgbaPixels
  alpha: Uint8Array
}

function blendedCropPlanes(params: BlendedCropParams): Plane[] {
  const { source, model, alpha } = params
  const levels = levelsFor(source.width, source.height)
  const weightPyramid = gaussianPyramid(weightPlane({ source, model, alpha }), levels)

  return [0, 1, 2].map((channel) => {
    return blendLaplacians({ source, model, weightPyramid, levels, channel })
  })
}

interface WriteCropParams {
  out: Buffer
  geometric: Uint8Array
  model: RgbaPixels
  planes: Plane[]
  rect: PixelBounds
  sourceWidth: number
}

function writeCropBand(params: WriteCropParams): void {
  const { out, geometric, model, planes, rect, sourceWidth } = params
  const width = rect.right - rect.left
  const height = rect.bottom - rect.top

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const globalIndex = (rect.top + y) * sourceWidth + rect.left + x

      if (
        !isBandValue(geometric[globalIndex] ?? 0) ||
        (model.data[globalIndex * 4 + 3] ?? 255) === 0
      ) {
        continue
      }

      const cropIndex = y * width + x
      const offset = globalIndex * 4

      for (const channel of [0, 1, 2]) {
        const value = planes[channel]?.data[cropIndex] ?? 0

        out[offset + channel] = clamp(Math.round(value), 0, 255)
      }
    }
  }
}

/**
 * Multi-band Laplacian blend restricted to the geometric feather band.
 * Outside the band the direct composite stays: model in the core, source out.
 */
export function blendBandMultiBand(params: BandBlendParams): Buffer {
  const { source, model, alpha, geometric } = params
  const { width, height } = source
  const bounds = bandBounds({ geometric, width, height })
  const out = directComposite(params)

  if (isNil(bounds)) {
    return out
  }

  const levels = levelsFor(width, height)
  const rect = cropRect({ bounds, width, height, marginPx: 1 << (levels + 1) })
  const cropSource = cropPixels({ pixels: source, rect })
  const cropModel = cropPixels({ pixels: model, rect })
  const cropMask = cropAlpha({ alpha, sourceWidth: width, rect })
  const planes = blendedCropPlanes({ source: cropSource, model: cropModel, alpha: cropMask })

  writeCropBand({ out, geometric, model, planes, rect, sourceWidth: width })

  return out
}
