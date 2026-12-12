const HALF = 2

/**
 * Distance between the liquid rim and the edge it follows.
 */
export const RIM_INSET = 1

/**
 * Clearance between the button and the cut-out edge. It matches the rim inset,
 * so one line wraps the button at the same distance on every side.
 */
export const CUTOUT_GAP = RIM_INSET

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
  buttonTop: number
  buttonBottom: number
  panelRadius: number
  buttonRadius: number
  gap: number
  inset: number
}

interface ShapeRadii {
  panelTopLeft: number
  panelTopRight: number
  panelBottomLeft: number
  buttonBottomLeft: number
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
  cutout: ShapeCutout
  radii: ShapeRadii
  bounds: ShapeBounds
}

interface FieldOutlineParams {
  panelOuter: number
  width: number
  cutoutLeft: number
  cutoutTop: number
  cutoutRadius: number
  fieldBottom: number
  hasBite: boolean
  shift: number
}

function fieldOutline(params: FieldOutlineParams): string {
  const { panelOuter, width, cutoutLeft, cutoutTop, cutoutRadius, fieldBottom, hasBite, shift } =
    params

  const x = (value: number): string => {
    return String(half(value + shift))
  }

  const y = (value: number): string => {
    return String(half(value + shift))
  }

  if (!hasBite) {
    return [
      `M ${x(panelOuter)} ${y(0)}`,
      `L ${x(width - panelOuter)} ${y(0)}`,
      `Q ${x(width)} ${y(0)} ${x(width)} ${y(panelOuter)}`,
      `L ${x(width)} ${y(fieldBottom - panelOuter)}`,
      `Q ${x(width)} ${y(fieldBottom)} ${x(width - panelOuter)} ${y(fieldBottom)}`,
      `L ${x(panelOuter)} ${y(fieldBottom)}`,
      `Q ${x(0)} ${y(fieldBottom)} ${x(0)} ${y(fieldBottom - panelOuter)}`,
      `L ${x(0)} ${y(panelOuter)}`,
      `Q ${x(0)} ${y(0)} ${x(panelOuter)} ${y(0)}`,
      'Z',
    ].join(' ')
  }

  return [
    `M ${x(panelOuter)} ${y(0)}`,
    `L ${x(width - panelOuter)} ${y(0)}`,
    `Q ${x(width)} ${y(0)} ${x(width)} ${y(panelOuter)}`,
    `L ${x(width)} ${y(cutoutTop)}`,
    `L ${x(cutoutLeft + cutoutRadius)} ${y(cutoutTop)}`,
    `Q ${x(cutoutLeft)} ${y(cutoutTop)} ${x(cutoutLeft)} ${y(cutoutTop + cutoutRadius)}`,
    `L ${x(cutoutLeft)} ${y(fieldBottom)}`,
    `L ${x(panelOuter)} ${y(fieldBottom)}`,
    `Q ${x(0)} ${y(fieldBottom)} ${x(0)} ${y(fieldBottom - panelOuter)}`,
    `L ${x(0)} ${y(panelOuter)}`,
    `Q ${x(0)} ${y(0)} ${x(panelOuter)} ${y(0)}`,
    'Z',
  ].join(' ')
}

interface ButtonOutlineParams {
  width: number
  height: number
  cutoutLeft: number
  cutoutTop: number
  cutoutRadius: number
}

function buttonOutline(params: ButtonOutlineParams): string {
  const { width, height, cutoutLeft, cutoutTop, cutoutRadius } = params

  return [
    `M ${String(cutoutLeft + cutoutRadius)} ${String(cutoutTop)}`,
    `L ${String(width - cutoutRadius)} ${String(cutoutTop)}`,
    `Q ${String(width)} ${String(cutoutTop)} ${String(width)} ${String(cutoutTop + cutoutRadius)}`,
    `L ${String(width)} ${String(height - cutoutRadius)}`,
    `Q ${String(width)} ${String(height)} ${String(width - cutoutRadius)} ${String(height)}`,
    `L ${String(cutoutLeft + cutoutRadius)} ${String(height)}`,
    `Q ${String(cutoutLeft)} ${String(height)} ${String(cutoutLeft)} ${String(height - cutoutRadius)}`,
    `L ${String(cutoutLeft)} ${String(cutoutTop + cutoutRadius)}`,
    `Q ${String(cutoutLeft)} ${String(cutoutTop)} ${String(cutoutLeft + cutoutRadius)} ${String(cutoutTop)}`,
    'Z',
  ].join(' ')
}

/**
 * One silhouette: the prompt panel cut around the button, and the button rim.
 * The cut-out clears the button by the same gap on the left and the top, and
 * its corner shares the button corner center, so the rim stays concentric.
 */
export function shapePaths(params: ShapeParams): ShapePaths {
  const { panelWidth, panelHeight, buttonLeft, buttonRight, buttonTop, buttonBottom, gap, inset } =
    params

  const panelOuter = half(Math.max(0, params.panelRadius + inset))
  const buttonOuter = half(Math.max(0, params.buttonRadius + inset))
  const cutoutRadius = half(Math.max(0, params.buttonRadius + gap))
  const width = half(Math.max(panelWidth, buttonRight) + inset * HALF)
  const height = half(buttonBottom + inset * HALF)
  const panelEdge = half(panelHeight + inset * HALF)
  const cutoutLeft = half(buttonLeft + inset - gap)
  const cutoutTop = half(buttonTop + inset - gap)
  const hasBite = cutoutTop < panelEdge
  const biteBottom = cutoutTop + cutoutRadius
  let fieldBottom = panelEdge

  if (hasBite && biteBottom > panelEdge) {
    fieldBottom = biteBottom
  }

  const radii: ShapeRadii = {
    panelTopLeft: panelOuter,
    panelTopRight: panelOuter,
    panelBottomLeft: panelOuter,
    buttonBottomLeft: buttonOuter,
    buttonBottomRight: buttonOuter,
  }

  const field = fieldOutline({
    panelOuter,
    width,
    cutoutLeft,
    cutoutTop,
    cutoutRadius,
    fieldBottom,
    hasBite,
    shift: 0,
  })

  const panelClip = fieldOutline({
    panelOuter,
    width,
    cutoutLeft,
    cutoutTop,
    cutoutRadius,
    fieldBottom,
    hasBite,
    shift: -inset,
  })

  const button = buttonOutline({ width, height, cutoutLeft, cutoutTop, cutoutRadius })

  return {
    fill: `${field} ${button}`,
    panelClip,
    surfaceEnd: clamp01(panelEdge / height),
    cutout: {
      left: half(buttonLeft - gap),
      top: half(buttonTop - gap),
      radius: cutoutRadius,
    },
    radii,
    bounds: {
      left: -inset,
      top: -inset,
      width,
      height,
    },
  }
}
