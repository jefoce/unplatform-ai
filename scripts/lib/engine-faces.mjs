// @ts-check
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = fileURLToPath(new URL('../..', import.meta.url))

/**
 * Real photo with one face, shared by the smoke and its focused test.
 */
export const FACE_FIXTURE = path.join(ROOT, 'tests/fixtures/engines/photo.jpg')

/**
 * 16:9 photo with one clear 3/4 face, the shape that exposed the square squeeze.
 */
export const FACE_FIXTURE_16X9 = path.join(ROOT, 'tests/fixtures/engines/face-16x9.jpg')

/**
 * Fewest faces the fixture must yield before the Faces row passes.
 */
export const FACE_MIN_COUNT = 1

/**
 * Check one detector count against the face fixture minimum.
 * @param {number} count
 * @param {string} [file]
 * @returns {{ pass: boolean, detail: string }}
 */
export function faceCountCheck(count, file = FACE_FIXTURE) {
  if (count < FACE_MIN_COUNT) {
    return { pass: false, detail: `no face found on ${path.basename(file)}` }
  }

  return { pass: true, detail: `${count} faces` }
}

/**
 * Restored face peak may not exceed the source peak by this factor.
 */
export const FACE_ARTIFACT_RATIO_LIMIT = 1.5

/**
 * Largest 2D DFT power in a square patch outside the low band.
 * A bilinear downscale folds detail into a grid and raises this peak.
 * @param {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} image
 * @param {{ x: number, y: number, size: number }} region
 * @returns {number}
 */
export function faceArtifactPeak(image, region) {
  const { x, y, size } = region
  const patch = new Float64Array(size * size)
  let mean = 0

  for (let row = 0; row < size; row += 1) {
    for (let column = 0; column < size; column += 1) {
      const index = ((y + row) * image.width + (x + column)) * 4
      const value =
        ((image.data[index] ?? 0) + (image.data[index + 1] ?? 0) + (image.data[index + 2] ?? 0)) / 3

      patch[row * size + column] = value
      mean += value
    }
  }

  mean /= size * size

  let peak = 0

  for (let u = 0; u < size; u += 1) {
    for (let v = 0; v < size; v += 1) {
      const frequency = Math.hypot(u > size / 2 ? size - u : u, v > size / 2 ? size - v : v) / size

      if (frequency < 0.1) {
        continue
      }

      let real = 0
      let imaginary = 0

      for (let row = 0; row < size; row += 1) {
        for (let column = 0; column < size; column += 1) {
          const angle = (-2 * Math.PI * (u * column + v * row)) / size
          const value = (patch[row * size + column] ?? 0) - mean

          real += value * Math.cos(angle)
          imaginary += value * Math.sin(angle)
        }
      }

      peak = Math.max(peak, (real * real + imaginary * imaginary) / (size * size))
    }
  }

  return peak
}

/**
 * Compare the restored face peak with the source peak around one face center.
 * @param {{ x: number, y: number, size: number }} region
 * @param {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} source
 * @param {{ width: number, height: number, data: Uint8ClampedArray | Uint8Array }} restored
 * @returns {{ pass: boolean, detail: string }}
 */
export function faceArtifactCheck(region, source, restored) {
  const sourcePeak = faceArtifactPeak(source, region)
  const restoredPeak = faceArtifactPeak(restored, region)
  const ratio = sourcePeak > 0 ? restoredPeak / sourcePeak : 0
  const detail = `peak ${restoredPeak.toFixed(0)} vs ${sourcePeak.toFixed(0)}`
  const pass = sourcePeak > 0 && ratio <= FACE_ARTIFACT_RATIO_LIMIT

  return { pass, detail }
}
