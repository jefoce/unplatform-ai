import 'server-only'

interface RgbaFrameParams {
  frame: Buffer
  width: number
  height: number
}

/**
 * Adds the alpha byte the depth executor expects from an rgb24 frame.
 */
export function rgbaFrame(params: RgbaFrameParams): Buffer {
  const { frame, width, height } = params
  const out = Buffer.allocUnsafe(width * height * 4)
  let index = 0

  while (index < width * height) {
    out[index * 4] = frame[index * 3] ?? 0
    out[index * 4 + 1] = frame[index * 3 + 1] ?? 0
    out[index * 4 + 2] = frame[index * 3 + 2] ?? 0
    out[index * 4 + 3] = 255

    index += 1
  }

  return out
}

/**
 * Converts one grayscale value per pixel into an rgb24 frame.
 */
export function grayFrame(bytes: Uint8Array): Buffer {
  const out = Buffer.allocUnsafe(bytes.length * 3)

  for (const [index, value] of bytes.entries()) {
    out[index * 3] = value
    out[index * 3 + 1] = value
    out[index * 3 + 2] = value
  }

  return out
}
