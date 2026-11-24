const RESTORE_COLOR_LEVELS = 2

export const RESTORE_COLOR_EXISTS_MESSAGE = 'The image already has color'

interface GrayPixelsParams {
  data: Uint8Array | Uint8ClampedArray
  channels: number
}

/**
 * Mean channel spread under two levels, the same check the Restore engine runs.
 */
export function isGrayPixels(params: GrayPixelsParams): boolean {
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
