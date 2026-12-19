import 'server-only'

import sharp, { SHARP_INPUT_OPTIONS, sharpQueue } from './sharp'

export interface RawImage {
  data: Buffer
  width: number
  height: number
}

export async function readMaskPng(mask: Buffer): Promise<RawImage> {
  const { data, info } = await sharpQueue.run(() => {
    return sharp(mask, SHARP_INPUT_OPTIONS).greyscale().raw().toBuffer({ resolveWithObject: true })
  })

  return { data, width: info.width, height: info.height }
}
