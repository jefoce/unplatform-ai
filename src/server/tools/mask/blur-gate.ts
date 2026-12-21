import 'server-only'

import type { BlendAxis } from './blur-axis'
import { byteAt, distanceAt, floatAt, intAt, uint16At } from './read-at'
import type { SharpnessField } from './sharpness'

interface GateScanParams {
  alpha: Uint8Array
  strengths: Float32Array
  sharpness: SharpnessField
  bandValues: Uint16Array
  distances: Float64Array
  width: number
  xAxis: BlendAxis
  yAxis: BlendAxis
}

/**
 * True when at least one soft tile strength falls inside the gated band.
 */
export function hasGatedBlur(params: GateScanParams): boolean {
  const { alpha, strengths, sharpness, bandValues, distances, width, xAxis, yAxis } = params
  const { box, columns } = sharpness

  for (let y = 0; y < box.height; y += 1) {
    const row = (box.top + y) * width
    const boxRow = y * box.width
    const topRow = intAt(yAxis.lower, y) * columns
    const bottomRow = intAt(yAxis.upper, y) * columns
    const fy = floatAt(yAxis.mix, y)
    const invY = 1 - fy

    for (let x = 0; x < box.width; x += 1) {
      const boxIndex = boxRow + x

      if (byteAt(alpha, row + box.left + x) === 0) {
        continue
      }

      if (distanceAt(distances, boxIndex) >= uint16At(bandValues, boxIndex)) {
        continue
      }

      const x0 = intAt(xAxis.lower, x)
      const x1 = intAt(xAxis.upper, x)
      const fx = floatAt(xAxis.mix, x)
      const invX = 1 - fx
      const top = floatAt(strengths, topRow + x0) * invX + floatAt(strengths, topRow + x1) * fx

      const bottom =
        floatAt(strengths, bottomRow + x0) * invX + floatAt(strengths, bottomRow + x1) * fx

      if (top * invY + bottom * fy > 0) {
        return true
      }
    }
  }

  return false
}
