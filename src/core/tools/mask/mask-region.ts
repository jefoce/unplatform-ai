export interface MaskRect {
  x: number
  y: number
  width: number
  height: number
}

interface RectSize {
  width: number
  height: number
}

/**
 * Clips a rect to the mask bounds.
 * Returns null when nothing of the rect remains.
 */
export function clipMaskRect(rect: MaskRect, size: RectSize): MaskRect | null {
  const left = Math.max(0, Math.floor(rect.x))
  const top = Math.max(0, Math.floor(rect.y))
  const right = Math.min(size.width, Math.ceil(rect.x + rect.width))
  const bottom = Math.min(size.height, Math.ceil(rect.y + rect.height))

  if (right <= left || bottom <= top) {
    return null
  }

  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function unionMaskRects(first: MaskRect, second: MaskRect): MaskRect {
  const left = Math.min(first.x, second.x)
  const top = Math.min(first.y, second.y)
  const right = Math.max(first.x + first.width, second.x + second.width)
  const bottom = Math.max(first.y + first.height, second.y + second.height)

  return { x: left, y: top, width: right - left, height: bottom - top }
}

export function isSameMaskRect(first: MaskRect, second: MaskRect): boolean {
  return (
    first.x === second.x &&
    first.y === second.y &&
    first.width === second.width &&
    first.height === second.height
  )
}

interface MaskRectCopyParams {
  source: Uint8Array
  sourceWidth: number
  rect: MaskRect
}

/**
 * Copies one rect out of a row-major mask.
 */
export function copyMaskRect(params: MaskRectCopyParams): Uint8Array {
  const { source, sourceWidth, rect } = params
  const output = new Uint8Array(rect.width * rect.height)

  for (let row = 0; row < rect.height; row += 1) {
    const start = (rect.y + row) * sourceWidth + rect.x

    output.set(source.subarray(start, start + rect.width), row * rect.width)
  }

  return output
}

interface MaskRectWriteParams {
  target: Uint8Array
  targetWidth: number
  rect: MaskRect
  data: Uint8Array
}

/**
 * Writes a row-major rect back into a mask.
 */
export function writeMaskRect(params: MaskRectWriteParams): void {
  const { target, targetWidth, rect, data } = params

  for (let row = 0; row < rect.height; row += 1) {
    const start = (rect.y + row) * targetWidth + rect.x

    target.set(data.subarray(row * rect.width, (row + 1) * rect.width), start)
  }
}

interface MaskRectBlitParams {
  source: Uint8Array
  sourceRect: MaskRect
  target: Uint8Array
  targetWidth: number
  targetRect: MaskRect
}

/**
 * Copies a rect out of one buffer into another at a new origin.
 */
export function blitMaskRect(params: MaskRectBlitParams): void {
  const { source, sourceRect, target, targetWidth, targetRect } = params

  for (let row = 0; row < sourceRect.height; row += 1) {
    const start = (targetRect.y + row) * targetWidth + targetRect.x

    target.set(source.subarray(row * sourceRect.width, (row + 1) * sourceRect.width), start)
  }
}
