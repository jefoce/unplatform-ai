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

  const fill = [
    `M ${String(panelOuter)} 0`,
    `L ${String(width - panelOuter)} 0`,
    `Q ${String(width)} 0 ${String(width)} ${String(panelOuter)}`,
    `L ${String(width)} ${String(buttonEdge - buttonOuter)}`,
    `Q ${String(width)} ${String(buttonEdge)} ${String(width - buttonOuter)} ${String(buttonEdge)}`,
    `L ${String(buttonLeft + buttonOuter)} ${String(buttonEdge)}`,
    `Q ${String(buttonLeft)} ${String(buttonEdge)} ${String(buttonLeft)} ${String(buttonEdge - buttonOuter)}`,
    `L ${String(buttonLeft)} ${String(panelEdge + fillet)}`,
    `Q ${String(buttonLeft)} ${String(panelEdge)} ${String(buttonLeft - fillet)} ${String(panelEdge)}`,
    `L ${String(panelOuter)} ${String(panelEdge)}`,
    `Q 0 ${String(panelEdge)} 0 ${String(panelEdge - panelOuter)}`,
    `L 0 ${String(panelOuter)}`,
    `Q 0 0 ${String(panelOuter)} 0`,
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
