import { isNil } from 'lodash-es'

import type { MaskSize } from './mask-paint'

export const TINT = [255, 92, 92, 140] as const

interface ResizeMaskParams extends MaskSize {
  mask: Uint8Array | null
  sourceWidth: number
  sourceHeight: number
}

export function resizeMask(params: ResizeMaskParams): Uint8Array {
  const { width, height, mask, sourceWidth, sourceHeight } = params
  const next = new Uint8Array(width * height)

  if (isNil(mask)) {
    next.fill(255)

    return next
  }

  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(sourceHeight - 1, Math.floor((y / height) * sourceHeight))

    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(sourceWidth - 1, Math.floor((x / width) * sourceWidth))

      next[y * width + x] = mask[sourceY * sourceWidth + sourceX] ?? 0
    }
  }

  return next
}

interface TintPixelParams {
  data: Uint8ClampedArray
  index: number
  red: number
  green: number
  blue: number
  amount: number
}

function tintPixel(params: TintPixelParams): void {
  const { data, index, red, green, blue, amount } = params

  data[index] = Math.round((data[index] ?? 0) + (red - (data[index] ?? 0)) * amount)
  data[index + 1] = Math.round((data[index + 1] ?? 0) + (green - (data[index + 1] ?? 0)) * amount)
  data[index + 2] = Math.round((data[index + 2] ?? 0) + (blue - (data[index + 2] ?? 0)) * amount)
}

interface OverlayMaskParams extends MaskSize {
  context: CanvasRenderingContext2D
  displayMask: Uint8Array
}

export function overlayMask(params: OverlayMaskParams): void {
  const { context, displayMask, width, height } = params
  const frame = context.getImageData(0, 0, width, height)
  const [red, green, blue, alpha] = TINT
  const tintAlpha = alpha / 255

  for (const [pixel, value] of displayMask.entries()) {
    if (value >= 255) {
      continue
    }

    tintPixel({
      data: frame.data,
      index: pixel * 4,
      red,
      green,
      blue,
      amount: ((255 - value) / 255) * tintAlpha,
    })
  }

  context.putImageData(frame, 0, 0)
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
      const context = canvas.getContext('2d', { willReadFrequently: true })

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
