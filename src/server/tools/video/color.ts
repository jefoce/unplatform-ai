import 'server-only'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'

type ColorMatrix = 'bt601' | 'bt709'

/**
 * How a clip turns its stored YUV into RGB.
 */
export interface VideoColor {
  matrix: ColorMatrix
  isTagged: boolean
}

interface VideoColorParams extends PixelSize {
  videoLine: string
}

const HD_SHORT_SIDE = 720

const PIXEL_FORMAT_TAGS = /\b(?:yuv|nv|p0)\w*\(([^)]*)\)/u

const RANGE_TAGS: readonly string[] = ['tv', 'pc']

const BT601_TAGS: readonly string[] = ['smpte170m', 'bt470bg', 'smpte240m', 'fcc']

/**
 * Matrix name ffmpeg prints after the pixel format, for example `yuv420p(tv, bt709, progressive)`.
 */
function matrixTag(videoLine: string): string | null {
  const tags = (PIXEL_FORMAT_TAGS.exec(videoLine)?.[1] ?? '').split(/[,/]\s*/u)

  const tag = tags.find((item) => {
    return !RANGE_TAGS.includes(item)
  })

  const isMatrix = !isNil(tag) && (tag.startsWith('bt') || BT601_TAGS.includes(tag))

  if (!isMatrix) {
    return null
  }

  return tag
}

const HDR_TAGS = /\b(?:smpte2084|arib-std-b67|bt2020\w*)\b/u

/**
 * True for a clip with an HDR curve or wide colours, which 8-bit BT.709 cannot hold.
 */
export function isHdrLine(videoLine: string): boolean {
  return HDR_TAGS.test(videoLine)
}

/**
 * Colour of one clip from its ffmpeg stream line.
 * Players read an untagged clip as BT.709 from 720 lines up and as BT.601 below.
 */
export function videoColorOf(params: VideoColorParams): VideoColor {
  const { videoLine, width, height } = params
  const tag = matrixTag(videoLine)

  if (isNil(tag)) {
    const isHd = Math.min(width, height) >= HD_SHORT_SIDE
    const matrix = isHd ? 'bt709' : 'bt601'

    return { matrix, isTagged: false }
  }

  const isBt601 = BT601_TAGS.includes(tag)
  const matrix = isBt601 ? 'bt601' : 'bt709'

  return { matrix, isTagged: true }
}

/**
 * Decoder filter args. ffmpeg follows a tag by itself, but reads every untagged clip as BT.601.
 */
export function decodeColorArgs(color: VideoColor): string[] {
  if (color.isTagged) {
    return []
  }

  return ['-vf', `scale=in_color_matrix=${color.matrix}`]
}

interface EncodeShape {
  scaleTo?: PixelSize

  /** Part from the top left that stays. */
  cropTo?: PixelSize
}

/**
 * Encoder args that convert with the clip's own matrix and write it as a tag.
 */
export function encodeColorArgs(color: VideoColor, shape: EncodeShape = {}): string[] {
  const { scaleTo, cropTo } = shape
  const tag = color.matrix === 'bt709' ? 'bt709' : 'smpte170m'
  const convert = `out_color_matrix=${color.matrix}:out_range=tv`
  let filter = `scale=${convert}`

  if (!isNil(scaleTo)) {
    filter = `scale=${String(scaleTo.width)}:${String(scaleTo.height)}:${convert}`
  }

  if (!isNil(cropTo)) {
    filter = `crop=${String(cropTo.width)}:${String(cropTo.height)}:0:0,${filter}`
  }

  return [
    '-vf',
    filter,
    '-colorspace',
    tag,
    '-color_primaries',
    tag,
    '-color_trc',
    tag,
    '-color_range',
    'tv',
  ]
}
