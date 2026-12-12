export const FACE_ARTIFACT_LIMIT = 400_000

export interface TestImage {
  width: number
  height: number
  data: Uint8ClampedArray
}

export interface PatchRegion {
  left: number
  top: number
  size: number
}

export interface FlatImageParams {
  side: number
  value: number
}

export interface GratingParams {
  width: number
  height: number
}

export function flatImage(params: FlatImageParams): TestImage {
  const { side, value } = params
  const data = new Uint8ClampedArray(side * side * 4)

  for (let index = 0; index < side * side; index += 1) {
    data[index * 4] = value
    data[index * 4 + 1] = value
    data[index * 4 + 2] = value
    data[index * 4 + 3] = 255
  }

  return { width: side, height: side, data }
}

/**
 * A fine restored detail the real generator can add, at 0.42 cycles per pixel.
 */
export function gratingCrop(params: GratingParams): TestImage {
  const { width, height } = params
  const data = new Uint8ClampedArray(width * height * 4)
  const frequency = 0.42

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const value = Math.round(128 + 80 * Math.sin(2 * Math.PI * frequency * x))
      const index = (y * width + x) * 4

      data[index] = value
      data[index + 1] = value
      data[index + 2] = value
      data[index + 3] = 255
    }
  }

  return { width, height, data }
}

export function minAlpha(image: TestImage): number {
  let min = 255

  for (let index = 3; index < image.data.length; index += 4) {
    min = Math.min(min, image.data[index] ?? 255)
  }

  return min
}

interface Patch {
  values: Float64Array
  mean: number
}

function grayAt(image: TestImage, x: number, y: number): number {
  const index = (y * image.width + x) * 4

  return (
    ((image.data[index] ?? 0) + (image.data[index + 1] ?? 0) + (image.data[index + 2] ?? 0)) / 3
  )
}

function patchOf(image: TestImage, region: PatchRegion): Patch {
  const { left, top, size } = region
  const values = new Float64Array(size * size)
  let total = 0

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const value = grayAt(image, left + x, top + y)

      values[y * size + x] = value
      total += value
    }
  }

  return { values, mean: total / (size * size) }
}

function wrappedFrequency(bin: number, size: number): number {
  if (bin > size / 2) {
    return size - bin
  }

  return bin
}

function isLowBand(u: number, v: number, size: number): boolean {
  const frequency = Math.hypot(wrappedFrequency(u, size), wrappedFrequency(v, size)) / size

  return frequency < 0.1
}

function powerAt(patch: Patch, size: number, u: number, v: number): number {
  let real = 0
  let imaginary = 0

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const angle = (-2 * Math.PI * (u * x + v * y)) / size
      const value = (patch.values[y * size + x] ?? 0) - patch.mean

      real += value * Math.cos(angle)
      imaginary += value * Math.sin(angle)
    }
  }

  return (real * real + imaginary * imaginary) / (size * size)
}

/**
 * Largest 2D DFT power in the patch outside the low band.
 */
export function spectralPeak(image: TestImage, region: PatchRegion): number {
  const patch = patchOf(image, region)
  let peak = 0

  for (let u = 0; u < region.size; u += 1) {
    for (let v = 0; v < region.size; v += 1) {
      if (isLowBand(u, v, region.size)) {
        continue
      }

      peak = Math.max(peak, powerAt(patch, region.size, u, v))
    }
  }

  return peak
}
