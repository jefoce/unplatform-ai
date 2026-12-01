export interface StageBox {
  left: number
  top: number
  width: number
  height: number
}

export interface FitBoxParams {
  areaWidth: number
  areaHeight: number
  imageWidth: number
  imageHeight: number
}

/**
 * Keeps the fit gap equal to the stage padding.
 * Crossing fit then never moves the clip.
 */
const FIT_INSET_PX = 24

/**
 * Largest box with the image aspect that fits inside the stage area inset by the fit gap.
 */
export function fittedBox(params: FitBoxParams): StageBox | null {
  const { areaWidth, areaHeight, imageWidth, imageHeight } = params

  if (areaWidth <= 0 || areaHeight <= 0 || imageWidth <= 0 || imageHeight <= 0) {
    return null
  }

  const ratio = imageWidth / imageHeight
  const availableWidth = Math.max(0, areaWidth - FIT_INSET_PX * 2)
  const availableHeight = Math.max(0, areaHeight - FIT_INSET_PX * 2)
  const width = Math.min(availableWidth, availableHeight * ratio)
  const height = width / ratio

  return { left: (areaWidth - width) / 2, top: (areaHeight - height) / 2, width, height }
}

export interface StageDisplayScaleParams {
  imageWidth: number
  boxWidth: number
}

/**
 * Screen pixels per image pixel for the fitted stage.
 * Null until both the natural image width and the stage width are known.
 */
export function stageDisplayScale(params: StageDisplayScaleParams): number | null {
  const { imageWidth, boxWidth } = params

  if (!Number.isFinite(imageWidth) || imageWidth <= 0) {
    return null
  }

  if (!Number.isFinite(boxWidth) || boxWidth <= 0) {
    return null
  }

  const scale = boxWidth / imageWidth

  if (!Number.isFinite(scale) || scale <= 0) {
    return null
  }

  return scale
}

/**
 * Box scaled about its centre, the rect a zoomed canvas really occupies.
 */
export function zoomedBox(box: StageBox, scale: number): StageBox {
  const width = box.width * scale
  const height = box.height * scale

  return {
    left: box.left - (width - box.width) / 2,
    top: box.top - (height - box.height) / 2,
    width,
    height,
  }
}

export interface ImagePoint {
  x: number
  y: number
}

export interface PointerPixelParams {
  box: StageBox
  imageWidth: number
  imageHeight: number
  clientX: number
  clientY: number
}

/**
 * Image pixel under a client point, mapped through the fitted image rect.
 */
export function pointerPixel(params: PointerPixelParams): ImagePoint | null {
  const { box, imageWidth, imageHeight, clientX, clientY } = params

  if (box.width <= 0 || box.height <= 0) {
    return null
  }

  return {
    x: ((clientX - box.left) / box.width) * imageWidth,
    y: ((clientY - box.top) / box.height) * imageHeight,
  }
}

/**
 * Four corners of a box, clockwise from the top left.
 */
export function maskBoxCorners(box: StageBox): ImagePoint[] {
  return [
    { x: box.left, y: box.top },
    { x: box.left + box.width, y: box.top },
    { x: box.left, y: box.top + box.height },
    { x: box.left + box.width, y: box.top + box.height },
  ]
}
