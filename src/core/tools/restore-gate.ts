/**
 * Mean channel spread, in 0..255 levels, under which a thumbnail reads as gray.
 */
export const RESTORE_COLOR_LEVELS = 2

export interface GrayThumbnailParams {
  data: Uint8Array
  channels: number
}

/**
 * True when the mean absolute channel spread stays under two levels.
 * The colorize row stays enabled only for a gray image.
 */
export function isGrayThumbnail(params: GrayThumbnailParams): boolean {
  const { data, channels } = params

  if (channels < 3 || data.length < channels) {
    return false
  }

  let total = 0
  let pixels = 0

  for (let index = 0; index + channels <= data.length; index += channels) {
    const red = data[index] ?? 0
    const green = data[index + 1] ?? 0
    const blue = data[index + 2] ?? 0

    total += (Math.abs(red - green) + Math.abs(green - blue) + Math.abs(red - blue)) / 3
    pixels += 1
  }

  return pixels > 0 && total / pixels < RESTORE_COLOR_LEVELS
}

/**
 * Reason the colorize row shows when the source already carries color.
 */
export const RESTORE_COLOR_EXISTS_MESSAGE = 'The image already has color'

/**
 * Outcome text the panel shows when the faces row finds nothing to restore.
 */
export const RESTORE_NO_FACES_MESSAGE = 'No faces found in this image.'

/**
 * Info row the strip keeps until the user dismisses it.
 */
export const RESTORE_NO_FACES_ROW = 'Faces: no faces found'
