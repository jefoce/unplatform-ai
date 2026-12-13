import 'server-only'

import { isNil } from 'lodash-es'

import type { MaskFrame } from '@/core/mask/frame'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'
import { modelOutputSize } from './mask-output-size'

interface CropModelOutputParams {
  bytes: Buffer
  frame: MaskFrame
}

/**
 * Cuts the padding off a full-frame model output so the stored raw version
 * keeps the source aspect. An area crop never padded, so it stays as is.
 */
export async function cropModelOutputToSource(params: CropModelOutputParams): Promise<Buffer> {
  const { bytes, frame } = params

  if (frame.mode !== 'full-frame') {
    return bytes
  }

  const scaled = await sharpQueue.run(() => {
    return sharp(bytes, SHARP_INPUT_OPTIONS)
      .resize({ width: frame.frameWidth, height: frame.frameHeight, fit: 'fill' })
      .png()
      .toBuffer()
  })

  if (frame.padX === 0 && frame.padY === 0) {
    return scaled
  }

  return sharpQueue.run(() => {
    return sharp(scaled, SHARP_INPUT_OPTIONS)
      .extract({
        left: frame.padX,
        top: frame.padY,
        width: frame.sourceWidth,
        height: frame.sourceHeight,
      })
      .png()
      .toBuffer()
  })
}

interface StoredRawParams {
  fullOutput: Buffer
  frame?: MaskFrame
  width: number
  height: number
}

export interface StoredRawOutput {
  bytes: Buffer
  width: number
  height: number
}

/**
 * The stored raw version is the provider file with the padding cut off. The
 * provider's own file stays in the generation record, not as a version.
 */
export async function storedRawOutput(params: StoredRawParams): Promise<StoredRawOutput> {
  const { fullOutput, frame, width, height } = params

  if (!isNil(frame) && frame.mode === 'full-frame') {
    const bytes = await cropModelOutputToSource({ bytes: fullOutput, frame })

    return { bytes, width: frame.sourceWidth, height: frame.sourceHeight }
  }

  const size = await modelOutputSize(fullOutput, { width, height })

  return { bytes: fullOutput, width: size.width, height: size.height }
}
