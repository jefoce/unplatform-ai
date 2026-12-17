import 'server-only'

import { edgeAlpha } from '@/core/tools/matting/edges'
import type { ToolEdgeMode } from '@/core/tools/tool-inputs'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import {
  composeRgba,
  decodeImage,
  encodePng,
  maskBuffer,
  type RemoveBackgroundImageResult,
} from './engine'

export interface ApplyStoredMaskParams {
  source: string
  mask: string
  edge: ToolEdgeMode
}

async function readStoredMask(params: ApplyStoredMaskParams): Promise<Float32Array> {
  const { source, mask } = params
  const target = await sharp(source, SHARP_INPUT_OPTIONS).metadata()
  const width = target.width ?? 0
  const height = target.height ?? 0

  const decoded = await sharpQueue.run(async () => {
    return sharp(mask, SHARP_INPUT_OPTIONS)
      .resize(width, height, { fit: 'fill', kernel: 'cubic' })
      .greyscale()
      .raw()
      .toBuffer()
  })

  return Float32Array.from(decoded, (value) => {
    return value / 255
  })
}

/**
 * Rebuilds one RGBA version from its stored mask without running the model.
 */
export async function applyStoredMask(
  params: ApplyStoredMaskParams,
): Promise<RemoveBackgroundImageResult> {
  const { source, edge } = params

  const original = await decodeImage(source)
  const stored = await readStoredMask(params)
  const alpha = edgeAlpha({ mask: stored, edge })
  const rgba = composeRgba({ rgb: original, alpha })
  const data = await encodePng(rgba)

  const maskData = await encodePng(
    maskBuffer({ width: original.width, height: original.height, data: stored }),
  )

  return { data, mask: maskData, width: original.width, height: original.height }
}
