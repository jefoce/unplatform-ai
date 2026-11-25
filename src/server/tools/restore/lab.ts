import 'server-only'

import type { RgbaImage } from './image'

const WHITE = { x: 0.95047, y: 1, z: 1.08883 }

export interface LabImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

interface Xyz {
  x: number
  y: number
  z: number
}

interface Rgb {
  r: number
  g: number
  b: number
}

function linearize(channel: number): number {
  const value = channel / 255

  if (value <= 0.04045) {
    return (value / 12.92) * 100
  }

  return ((value + 0.055) / 1.055) ** 2.4 * 100
}

function srgbToXyz(params: Rgb): Xyz {
  const { r, g, b } = params

  return {
    x: r * 0.4124564 + g * 0.3575761 + b * 0.1804375,
    y: r * 0.2126729 + g * 0.7151522 + b * 0.072175,
    z: r * 0.0193339 + g * 0.119192 + b * 0.9503041,
  }
}

function labF(t: number): number {
  const delta = 6 / 29
  const cube = delta ** 3

  if (t > cube) {
    return Math.cbrt(t)
  }

  return t / (3 * delta * delta) + 4 / 29
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)))
}

/**
 * Convert straight RGBA to Lab bytes.
 * L holds 0..255 for 0..100, a and b are offset by 128.
 */
export function rgbaToLab(image: RgbaImage): LabImage {
  const data = new Uint8ClampedArray(image.width * image.height * 3)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 4

    const xyz = srgbToXyz({
      r: linearize(image.data[source] ?? 0),
      g: linearize(image.data[source + 1] ?? 0),
      b: linearize(image.data[source + 2] ?? 0),
    })

    const fx = labF(xyz.x / WHITE.x)
    const fy = labF(xyz.y / WHITE.y)
    const fz = labF(xyz.z / WHITE.z)
    const target = index * 3

    data[target] = clampByte(((116 * fy - 16) / 100) * 255)
    data[target + 1] = clampByte(500 * (fx - fy) + 128)
    data[target + 2] = clampByte(200 * (fy - fz) + 128)
  }

  return { width: image.width, height: image.height, data }
}

function inverseF(t: number): number {
  const delta = 6 / 29

  if (t > delta) {
    return t ** 3
  }

  return 3 * delta * delta * (t - 4 / 29)
}

function delinearize(value: number): number {
  const channel = value / 100

  if (channel <= 0.0031308) {
    return clampByte(channel * 12.92 * 255)
  }

  return clampByte((1.055 * channel ** (1 / 2.4) - 0.055) * 255)
}

interface LabInput {
  l: number
  a: number
  b: number
}

function labToXyz(params: LabInput): Xyz {
  const { l, a, b } = params
  const fy = (l + 16) / 116
  const fx = fy + a / 500
  const fz = fy - b / 200

  return {
    x: WHITE.x * inverseF(fx),
    y: WHITE.y * inverseF(fy),
    z: WHITE.z * inverseF(fz),
  }
}

function xyzToRgb(xyz: Xyz): Rgb {
  return {
    r: delinearize(xyz.x * 3.2404542 - xyz.y * 1.5371385 - xyz.z * 0.4985314),
    g: delinearize(-xyz.x * 0.969266 + xyz.y * 1.8760108 + xyz.z * 0.041556),
    b: delinearize(xyz.x * 0.0556434 - xyz.y * 0.2040259 + xyz.z * 1.0572252),
  }
}

/**
 * Convert Lab bytes back to straight RGBA with an opaque alpha.
 */
export function labToRgba(image: LabImage): RgbaImage {
  const data = new Uint8ClampedArray(image.width * image.height * 4)

  for (let index = 0; index < image.width * image.height; index += 1) {
    const source = index * 3

    const rgb = xyzToRgb(
      labToXyz({
        l: ((image.data[source] ?? 0) / 255) * 100,
        a: (image.data[source + 1] ?? 0) - 128,
        b: (image.data[source + 2] ?? 0) - 128,
      }),
    )

    const target = index * 4

    data[target] = rgb.r
    data[target + 1] = rgb.g
    data[target + 2] = rgb.b
    data[target + 3] = 255
  }

  return { width: image.width, height: image.height, data }
}

export interface JoinLabParams {
  width: number
  height: number
  l: Uint8Array
  ab: Uint8Array
}

/**
 * Join original L bytes with a predicted ab plane, L untouched.
 */
export function joinLab(params: JoinLabParams): LabImage {
  const { width, height, l, ab } = params
  const data = new Uint8ClampedArray(width * height * 3)

  for (let index = 0; index < width * height; index += 1) {
    data[index * 3] = l[index] ?? 0
    data[index * 3 + 1] = ab[index * 2] ?? 128
    data[index * 3 + 2] = ab[index * 2 + 1] ?? 128
  }

  return { width, height, data }
}
