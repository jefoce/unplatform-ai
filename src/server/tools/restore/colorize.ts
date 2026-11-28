import 'server-only'

import { RESTORE_COLOR_THUMB_PX, RESTORE_MODEL_SIDE_PX } from '@/core/constants'
import { isGrayThumbnail } from '@/core/tools/restore-gate'

import { resizeRaw, type RgbaImage } from './image'
import { joinLab, labToRgba, rgbaToLab } from './lab'

export interface AbPlane {
  width: number
  height: number
  data: Uint8Array
}

export interface ColorizeExecutor {
  run: (gray: RgbaImage, signal?: AbortSignal) => Promise<AbPlane>
}

export interface ColorizeParams {
  image: RgbaImage
  executor: ColorizeExecutor
  signal?: AbortSignal
}

export interface GrayGateParams {
  image: RgbaImage
}

function lChannel(image: RgbaImage): Uint8Array {
  const lab = rgbaToLab(image)
  const l = new Uint8Array(image.width * image.height)

  for (let index = 0; index < l.length; index += 1) {
    l[index] = lab.data[index * 3] ?? 0
  }

  return l
}

function grayRgb(l: Uint8Array): Uint8Array {
  const data = new Uint8Array(l.length * 3)

  for (const [index, element] of l.entries()) {
    const value = element ?? 0

    data[index * 3] = value
    data[index * 3 + 1] = value
    data[index * 3 + 2] = value
  }

  return data
}

/**
 * True when a 64 px thumbnail shows no channel spread worth colorizing.
 * The panel uses the same check to disable the Colorize row.
 */
export async function isGrayImage(params: GrayGateParams): Promise<boolean> {
  const { image } = params
  const pixels = Buffer.from(image.data.buffer, image.data.byteOffset, image.data.byteLength)

  const thumb = await resizeRaw({
    data: pixels,
    width: image.width,
    height: image.height,
    channels: 4,
    outWidth: RESTORE_COLOR_THUMB_PX,
    outHeight: RESTORE_COLOR_THUMB_PX,
  })

  return isGrayThumbnail({ data: new Uint8Array(thumb), channels: 4 })
}

/**
 * Colorize from L only. L stays byte-identical, the predicted ab plane
 * comes back at model size and is resized to the source.
 * Mirrors the DDColor inference script, which feeds gray L at 512 and
 * joins the predicted ab with the original L at full size.
 */
export async function colorizeImage(params: ColorizeParams): Promise<RgbaImage> {
  const { image, executor, signal } = params
  const l = lChannel(image)

  const gray = await resizeRaw({
    data: grayRgb(l),
    width: image.width,
    height: image.height,
    channels: 3,
    outWidth: RESTORE_MODEL_SIDE_PX,
    outHeight: RESTORE_MODEL_SIDE_PX,
  })

  const modelGray: RgbaImage = {
    width: RESTORE_MODEL_SIDE_PX,
    height: RESTORE_MODEL_SIDE_PX,
    data: new Uint8ClampedArray(gray),
  }

  const predicted = await executor.run(modelGray, signal)

  const ab = await resizeRaw({
    data: predicted.data,
    width: predicted.width,
    height: predicted.height,
    channels: 2,
    outWidth: image.width,
    outHeight: image.height,
  })

  return labToRgba(joinLab({ width: image.width, height: image.height, l, ab: new Uint8Array(ab) }))
}
