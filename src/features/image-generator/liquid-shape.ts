export const FILLET_MIN = 16
export const FILLET_MAX = 26
export const TOP_RADIUS_MAX = 24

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

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value))
}

export interface ShapeParams {
  width: number
  panelHeight: number
  buttonLeft: number
  buttonBottom: number
  radius: number
  fillet: number
}

interface ShapeRadii {
  topLeft: number
  topRight: number
  bottomRight: number
  bottomLeft: number
}

export interface ShapePaths {
  fill: string
  surfaceEnd: number
  accentStart: number
  radii: ShapeRadii
}

/**
 * One silhouette: the prompt panel, a neck above the button and the button body.
 * Every outer corner shares one radius, and the only other curve is the inner fillet.
 */
export function shapePaths(params: ShapeParams): ShapePaths {
  const { width, panelHeight, buttonLeft, buttonBottom, fillet } = params
  const radius = half(Math.max(0, params.radius))

  const outer = Math.min(
    TOP_RADIUS_MAX,
    radius,
    width / HALF,
    panelHeight / HALF,
    buttonBottom / HALF,
  )

  const radii: ShapeRadii = {
    topLeft: outer,
    topRight: outer,
    bottomRight: outer,
    bottomLeft: outer,
  }

  const fill = [
    `M ${String(outer)} 0`,
    `L ${String(width - outer)} 0`,
    `Q ${String(width)} 0 ${String(width)} ${String(outer)}`,
    `L ${String(width)} ${String(buttonBottom - outer)}`,
    `Q ${String(width)} ${String(buttonBottom)} ${String(width - outer)} ${String(buttonBottom)}`,
    `L ${String(buttonLeft + outer)} ${String(buttonBottom)}`,
    `Q ${String(buttonLeft)} ${String(buttonBottom)} ${String(buttonLeft)} ${String(buttonBottom - outer)}`,
    `L ${String(buttonLeft)} ${String(panelHeight + fillet)}`,
    `Q ${String(buttonLeft)} ${String(panelHeight)} ${String(buttonLeft - fillet)} ${String(panelHeight)}`,
    `L ${String(outer)} ${String(panelHeight)}`,
    `Q 0 ${String(panelHeight)} 0 ${String(panelHeight - outer)}`,
    `L 0 ${String(outer)}`,
    `Q 0 0 ${String(outer)} 0`,
    'Z',
  ].join(' ')

  const surfaceEnd = clamp01(panelHeight / buttonBottom)
  const accentStart = clamp01((panelHeight + 1) / buttonBottom)

  return { fill, surfaceEnd, accentStart, radii }
}
