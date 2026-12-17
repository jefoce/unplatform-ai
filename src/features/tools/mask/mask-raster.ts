import { isNil } from 'lodash-es'

import type { MaskRect } from '@/core/tools/mask/mask-region'

export const TINT = [255, 92, 92, 140] as const

/**
 * Brand accent at 45 percent, used by the clean up mask.
 */
export const CLEAN_UP_TINT = [168, 255, 62, 115] as const

interface BuildTintParams {
  mask: Uint8Array
  maskWidth: number
  rect: MaskRect
  tint?: readonly [number, number, number, number]
}

/**
 * Builds RGBA pixels for one mask rect. Empty mask pixels stay transparent.
 */
export function buildTintPixels(params: BuildTintParams): Uint8ClampedArray<ArrayBuffer> {
  const { mask, maskWidth, rect } = params
  const [red, green, blue, alpha] = params.tint ?? TINT
  const pixels = new Uint8ClampedArray(rect.width * rect.height * 4)

  for (let row = 0; row < rect.height; row += 1) {
    const maskRow = (rect.y + row) * maskWidth + rect.x
    const pixelRow = row * rect.width

    for (let column = 0; column < rect.width; column += 1) {
      const value = mask[maskRow + column] ?? 0

      if (value === 0) {
        continue
      }

      const offset = (pixelRow + column) * 4

      pixels[offset] = red
      pixels[offset + 1] = green
      pixels[offset + 2] = blue
      pixels[offset + 3] = Math.round((value / 255) * alpha)
    }
  }

  return pixels
}

interface LoadMaskParams {
  src: string
  width: number
  height: number
}

export function loadMaskBytes(params: LoadMaskParams): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const canvas = document.createElement('canvas')

    canvas.width = params.width
    canvas.height = params.height

    image.onload = () => {
      const context = canvas.getContext('2d')

      if (isNil(context)) {
        reject(new Error('Mask canvas is unavailable'))

        return
      }

      context.drawImage(image, 0, 0, params.width, params.height)
      const frame = context.getImageData(0, 0, params.width, params.height)
      const mask = new Uint8Array(params.width * params.height)

      for (const [pixel] of mask.entries()) {
        mask[pixel] = frame.data[pixel * 4] ?? 0
      }

      resolve(mask)
    }

    image.onerror = () => {
      reject(new Error('Mask image could not be loaded'))
    }

    image.src = params.src
  })
}
