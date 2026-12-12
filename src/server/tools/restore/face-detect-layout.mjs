// @ts-check

/**
 * Centers an aspect-kept image inside the fixed square YuNet input.
 * The model only accepts 640x640, so padding replaces the old 1.8x squeeze.
 * @param {number} width
 * @param {number} height
 * @param {number} side
 * @returns {{ fitWidth: number, fitHeight: number, offsetX: number, offsetY: number }}
 */
export function faceDetectLayout(width, height, side) {
  const scale = Math.min(side / width, side / height)
  const fitWidth = Math.max(1, Math.round(width * scale))
  const fitHeight = Math.max(1, Math.round(height * scale))

  return {
    fitWidth,
    fitHeight,
    offsetX: Math.floor((side - fitWidth) / 2),
    offsetY: Math.floor((side - fitHeight) / 2),
  }
}

/**
 * Paints one fit image onto a black square at the layout offsets.
 * @param {{ data: Uint8Array | Uint8ClampedArray, width: number, height: number }} image
 * @param {number} side
 * @param {{ fitWidth: number, fitHeight: number, offsetX: number, offsetY: number }} layout
 * @returns {{ width: number, height: number, data: Uint8ClampedArray }}
 */
export function letterboxImage(image, side, layout) {
  const data = new Uint8ClampedArray(side * side * 4)
  const rowBytes = layout.fitWidth * 4

  for (let index = 0; index < side * side; index += 1) {
    data[index * 4 + 3] = 255
  }

  for (let row = 0; row < layout.fitHeight; row += 1) {
    const sourceStart = row * rowBytes
    const targetStart = ((layout.offsetY + row) * side + layout.offsetX) * 4

    data.set(image.data.subarray(sourceStart, sourceStart + rowBytes), targetStart)
  }

  return { width: side, height: side, data }
}
