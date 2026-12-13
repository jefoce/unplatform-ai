import 'server-only'

import type { MaskFrame } from '@/core/mask/frame'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from '../../media/sharp'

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
