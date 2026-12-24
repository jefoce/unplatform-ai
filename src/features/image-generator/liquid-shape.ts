const HALF = 2

/**
 * Distance between the liquid rim and the edge it follows.
 */
export const RIM_INSET = 1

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
  panelWidth: number
  panelHeight: number
  buttonLeft: number
  buttonRight: number
  buttonBottom: number
  panelRadius: number
  buttonRadius: number
  inset: number
}

interface ShapeRadii {
  panelTopLeft: number
  panelTopRight: number
  panelBottomLeft: number
  buttonBottomLeft: number
  buttonBottomRight: number
}

interface ShapeBounds {
  left: number
  top: number
  width: number
  height: number
}

export interface ShapePaths {
  fill: string
  surfaceEnd: number
  fillet: number
  radii: ShapeRadii
  bounds: ShapeBounds
}

interface CornerParams {
  radius: number
  x: number
  y: number

  /** The neck bends inward, against the direction of the outline. */
  isInner?: boolean
}

/**
 * Quarter circle to a point, the same curve a CSS border radius draws.
 * A quadratic curve bulges past the circle, so the gap to the button grew in its corners.
 */
function corner(params: CornerParams): string {
  const { radius, x, y, isInner = false } = params
  const sweep = isInner ? 0 : 1

  return `A ${String(radius)} ${String(radius)} 0 0 ${String(sweep)} ${String(x)} ${String(y)}`
}

/**
 * One silhouette: the prompt panel, a neck above the button and the button body.
 * Every outer edge clears the field or button it follows by the rim inset, so a
 * single stroke sits outside both in every state.
 */
export function shapePaths(params: ShapeParams): ShapePaths {
  const { panelWidth, panelHeight, buttonLeft, buttonRight, buttonBottom, inset } = params

  const panelOuter = half(Math.max(0, params.panelRadius + inset))
  const buttonOuter = half(Math.max(0, params.buttonRadius + inset))
  const width = half(Math.max(panelWidth, buttonRight) + inset * HALF)
  const height = half(buttonBottom + inset * HALF)
  const panelEdge = half(panelHeight + inset * HALF)
  const buttonEdge = height
  const neck = half(buttonEdge - panelEdge)
  const room = half(buttonEdge - buttonOuter - panelEdge)

  const fillet = half(Math.max(0, Math.min(buttonLeft / HALF, neck / HALF, room)))

  const radii: ShapeRadii = {
    panelTopLeft: panelOuter,
    panelTopRight: panelOuter,
    panelBottomLeft: panelOuter,
    buttonBottomLeft: buttonOuter,
    buttonBottomRight: buttonOuter,
  }

  const buttonTop = buttonEdge - buttonOuter

  const fill = [
    `M ${String(panelOuter)} 0`,
    `L ${String(width - panelOuter)} 0`,
    corner({ radius: panelOuter, x: width, y: panelOuter }),
    `L ${String(width)} ${String(buttonTop)}`,
    corner({ radius: buttonOuter, x: width - buttonOuter, y: buttonEdge }),
    `L ${String(buttonLeft + buttonOuter)} ${String(buttonEdge)}`,
    corner({ radius: buttonOuter, x: buttonLeft, y: buttonTop }),
    `L ${String(buttonLeft)} ${String(panelEdge + fillet)}`,
    corner({ radius: fillet, x: buttonLeft - fillet, y: panelEdge, isInner: true }),
    `L ${String(panelOuter)} ${String(panelEdge)}`,
    corner({ radius: panelOuter, x: 0, y: panelEdge - panelOuter }),
    `L 0 ${String(panelOuter)}`,
    corner({ radius: panelOuter, x: panelOuter, y: 0 }),
    'Z',
  ].join(' ')

  const surfaceEnd = clamp01(panelEdge / height)

  return {
    fill,
    surfaceEnd,
    fillet,
    radii,
    bounds: {
      left: -inset,
      top: -inset,
      width,
      height,
    },
  }
}
