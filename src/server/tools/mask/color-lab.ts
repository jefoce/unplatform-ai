import 'server-only'

import { clamp } from 'lodash-es'

export interface Lab {
  l: number
  a: number
  b: number
}

const WHITE = { x: 0.95047, y: 1, z: 1.08883 } as const
const EPSILON = 216 / 24_389
const KAPPA = 24_389 / 27

function toLinear(value: number): number {
  const channel = value / 255

  if (channel <= 0.04045) {
    return channel / 12.92
  }

  return ((channel + 0.055) / 1.055) ** 2.4
}

function toChannel(value: number): number {
  if (value <= 0.0031308) {
    return value * 12.92
  }

  return 1.055 * value ** (1 / 2.4) - 0.055
}

function labCurve(value: number): number {
  if (value > EPSILON) {
    return Math.cbrt(value)
  }

  return (KAPPA * value + 16) / 116
}

function labInverse(value: number): number {
  const cube = value ** 3

  if (cube > EPSILON) {
    return cube
  }

  return (116 * value - 16) / KAPPA
}

/**
 * sRGB to CIELAB, D65 white.
 */
export function rgbToLab(rgb: readonly [number, number, number]): Lab {
  const red = toLinear(rgb[0])
  const green = toLinear(rgb[1])
  const blue = toLinear(rgb[2])

  const x = (red * 0.4124564 + green * 0.3575761 + blue * 0.1804375) / WHITE.x
  const y = red * 0.2126729 + green * 0.7151522 + blue * 0.072175
  const z = (red * 0.0193339 + green * 0.119192 + blue * 0.9503041) / WHITE.z

  const fx = labCurve(x)
  const fy = labCurve(y)
  const fz = labCurve(z)

  return { l: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) }
}

/**
 * CIELAB back to sRGB, rounded and clamped.
 */
export function labToRgb(value: Lab): [number, number, number] {
  const fy = (value.l + 16) / 116
  const fx = fy + value.a / 500
  const fz = fy - value.b / 200

  const x = labInverse(fx) * WHITE.x
  const y = labInverse(fy) * WHITE.y
  const z = labInverse(fz) * WHITE.z

  const red = x * 3.2404542 + y * -1.5371385 + z * -0.4985314
  const green = x * -0.969266 + y * 1.8760108 + z * 0.041556
  const blue = x * 0.0556434 + y * -0.2040259 + z * 1.0572252

  return [
    clamp(Math.round(toChannel(red) * 255), 0, 255),
    clamp(Math.round(toChannel(green) * 255), 0, 255),
    clamp(Math.round(toChannel(blue) * 255), 0, 255),
  ]
}

/**
 * CIE76 distance between two Lab colors.
 */
export function deltaE76(first: Lab, second: Lab): number {
  return Math.hypot(first.l - second.l, first.a - second.a, first.b - second.b)
}
