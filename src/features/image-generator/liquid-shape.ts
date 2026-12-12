const HALF = 2

export function half(value: number): number {
  return Math.round(value * HALF) / HALF
}

export function radiusOf(value: string): number {
  const parsed = Number.parseFloat(value)

  if (Number.isFinite(parsed)) {
    return parsed
  }

  return 0
}

export interface ShapeParams {
  panelWidth: number
  panelHeight: number
  buttonLeft: number
  buttonRight: number
  buttonTop: number
  buttonBottom: number
  panelRadius: number
  buttonRadius: number
  gap: number
  inset: number
}

interface CornerRadii {
  topLeft: number
  topRight: number
  bottomRight: number
  bottomLeft: number
}

interface ShapeRadii {
  panelTopLeft: number
  panelTopRight: number
  panelBottomLeft: number
  buttonBottomRight: number
}

interface ShapeCutout {
  left: number
  top: number
  radius: number
}

interface ShapeBounds {
  left: number
  top: number
  width: number
  height: number
}

export interface ShapePaths {
  fill: string
  panelClip: string
  surfaceEnd: number
  hasCutout: boolean
  cutout: ShapeCutout
  radii: ShapeRadii
  bounds: ShapeBounds
}

interface ClampRadiusParams {
  value: number
  width: number
  height: number
}

function clampRadius(params: ClampRadiusParams): number {
  const { value, width, height } = params

  return half(Math.max(0, Math.min(value, width / HALF, height / HALF)))
}

interface RoundedRectParams {
  width: number
  height: number
  radii: CornerRadii
}

function roundedRect(params: RoundedRectParams): string {
  const { width, height, radii } = params
  const { topLeft, topRight, bottomRight, bottomLeft } = radii

  return [
    `M ${String(topLeft)} 0`,
    `L ${String(width - topRight)} 0`,
    `Q ${String(width)} 0 ${String(width)} ${String(topRight)}`,
    `L ${String(width)} ${String(height - bottomRight)}`,
    `Q ${String(width)} ${String(height)} ${String(width - bottomRight)} ${String(height)}`,
    `L ${String(bottomLeft)} ${String(height)}`,
    `Q 0 ${String(height)} 0 ${String(height - bottomLeft)}`,
    `L 0 ${String(topLeft)}`,
    `Q 0 0 ${String(topLeft)} 0`,
    'Z',
  ].join(' ')
}

interface CutoutPathParams {
  left: number
  top: number
  right: number
  bottom: number
  radius: number
}

/**
 * Counter-clockwise subpath, so the non-zero fill rule removes it from the panel.
 */
function cutoutPath(params: CutoutPathParams): string {
  const { left, top, right, bottom, radius } = params

  return [
    `M ${String(right)} ${String(bottom)}`,
    `L ${String(left)} ${String(bottom)}`,
    `L ${String(left)} ${String(top + radius)}`,
    `Q ${String(left)} ${String(top)} ${String(left + radius)} ${String(top)}`,
    `L ${String(right)} ${String(top)}`,
    `L ${String(right)} ${String(bottom)}`,
    'Z',
  ].join(' ')
}

interface CutoutFitParams {
  panelWidth: number
  panelHeight: number
  left: number
  top: number
  right: number
  bottom: number
}

function cutoutFits(params: CutoutFitParams): boolean {
  const { panelWidth, panelHeight, left, top, right, bottom } = params

  return (
    panelWidth > 0 &&
    panelHeight > 0 &&
    right - left > 0 &&
    bottom - top > 0 &&
    left < panelWidth &&
    top < panelHeight
  )
}

interface CutoutGeometry {
  left: number
  top: number
  right: number
  bottom: number
  radius: number
}

function cutoutGeometry(params: ShapeParams): CutoutGeometry {
  const {
    panelWidth,
    panelHeight,
    buttonLeft,
    buttonRight,
    buttonTop,
    buttonBottom,
    buttonRadius,
    gap,
  } = params

  const left = half(buttonLeft - gap)
  const top = half(buttonTop - gap)
  const right = half(Math.min(buttonRight, panelWidth))
  const bottom = half(Math.min(buttonBottom, panelHeight))

  return {
    left,
    top,
    right,
    bottom,
    radius: clampRadius({ value: buttonRadius + gap, width: right - left, height: bottom - top }),
  }
}

/**
 * One outline: the panel with the action button cut out of its bottom-right corner.
 * The cut-out clears the button by the same gap on the left and the top. Its corner
 * and the panel's outer corner stay concentric with the button corners.
 */
export function shapePaths(params: ShapeParams): ShapePaths {
  const { panelWidth, panelHeight, buttonRadius, inset } = params

  const panelCorner = clampRadius({
    value: params.panelRadius,
    width: panelWidth,
    height: panelHeight,
  })

  const outerCorner = clampRadius({
    value: buttonRadius + inset,
    width: panelWidth,
    height: panelHeight,
  })

  const cutout = cutoutGeometry(params)

  const hasCutout = cutoutFits({
    panelWidth,
    panelHeight,
    left: cutout.left,
    top: cutout.top,
    right: cutout.right,
    bottom: cutout.bottom,
  })

  const radii: ShapeRadii = {
    panelTopLeft: panelCorner,
    panelTopRight: panelCorner,
    panelBottomLeft: panelCorner,
    buttonBottomRight: outerCorner,
  }

  const panel = roundedRect({
    width: panelWidth,
    height: panelHeight,
    radii: {
      topLeft: panelCorner,
      topRight: panelCorner,
      bottomRight: outerCorner,
      bottomLeft: panelCorner,
    },
  })

  const panelClip = hasCutout
    ? `${panel} ${cutoutPath({
        left: cutout.left,
        top: cutout.top,
        right: cutout.right,
        bottom: cutout.bottom,
        radius: cutout.radius,
      })}`
    : panel

  return {
    fill: panelClip,
    panelClip,
    surfaceEnd: 1,
    hasCutout,
    cutout: {
      left: cutout.left,
      top: cutout.top,
      radius: cutout.radius,
    },
    radii,
    bounds: {
      left: 0,
      top: 0,
      width: panelWidth,
      height: panelHeight,
    },
  }
}
