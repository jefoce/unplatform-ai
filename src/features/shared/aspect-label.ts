import { isNil } from 'lodash-es'

import { parseAspect } from '@/core/media/geometry'

function greatestCommonDivisor(a: number, b: number): number {
  if (b === 0) {
    return a
  }

  return greatestCommonDivisor(b, a % b)
}

/**
 * Display label for an aspect choice. `auto` reads as a word.
 * A pixel ratio such as 1280:1280 reduces to 1:1.
 */
export function aspectLabel(value: string): string {
  if (value === 'auto') {
    return 'Auto'
  }

  const sides = parseAspect(value)

  if (isNil(sides)) {
    return value
  }

  const [width, height] = sides

  if (!Number.isInteger(width) || !Number.isInteger(height)) {
    return value
  }

  // Preset ratios such as 21:9 and 9:21 keep their canonical names.
  if (width <= 32 && height <= 32) {
    return value
  }

  const divisor = greatestCommonDivisor(width, height)

  return `${String(width / divisor)}:${String(height / divisor)}`
}
