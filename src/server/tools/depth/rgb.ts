import 'server-only'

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
