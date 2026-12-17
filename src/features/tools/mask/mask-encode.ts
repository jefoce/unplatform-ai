import { isNil, isString } from 'lodash-es'

interface EncodeMaskParams {
  mask: Uint8Array
  width: number
  height: number
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()

    reader.onload = () => {
      if (isString(reader.result)) {
        resolve(reader.result)

        return
      }

      reject(new Error('Mask image encoded without a data URL'))
    }

    reader.onerror = () => {
      reject(reader.error ?? new Error('Mask image could not be encoded'))
    }

    reader.readAsDataURL(blob)
  })
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (isNil(blob)) {
        reject(new Error('Mask image could not be encoded'))

        return
      }

      resolve(blob)
    }, 'image/png')
  })
}

/**
 * Encodes the mask as a grayscale PNG data URL.
 */
export async function encodeMask(params: EncodeMaskParams): Promise<string> {
  const { mask, width, height } = params
  const canvas = document.createElement('canvas')

  canvas.width = width
  canvas.height = height

  const context = canvas.getContext('2d')

  if (isNil(context)) {
    throw new Error('Mask canvas is unavailable')
  }

  const image = context.createImageData(width, height)

  for (const [index, value] of mask.entries()) {
    const offset = index * 4

    image.data[offset] = value
    image.data[offset + 1] = value
    image.data[offset + 2] = value
    image.data[offset + 3] = 255
  }

  context.putImageData(image, 0, 0)

  return blobToDataUrl(await canvasToBlob(canvas))
}
