import { isNil } from 'lodash-es'

import type { EngineGrade } from '../grade/grade'
import type { PixelSize } from '../media/geometry'
import { type EffectId, effectShare } from './effects'

export interface GradeMark {
  id: EffectId

  /** Percent. */
  amount: number
}

/** The Grade tool lights only bright parts, the timeline all of them. Measured on photos. */
const HALATION_SHARE = 0.2
const BLOOM_SHARE = 0.1

/** The Grade tool puts less grain into dark and bright parts. Measured on photos. */
const GRAIN_SHARE = 0.77

/** Blur of the Grade tool as a share of the short side, and the part of it at full strength. */
const SOFTEN_SIGMA = 0.0025
const SOFTEN_MIX = 0.7

/** A faint blur over the sharp picture looks like a smaller blur of the whole. */
function softenAmount(soften: number, size: PixelSize | null): number {
  let short = 1

  if (!isNil(size)) {
    short = Math.min(size.width, size.height) / size.height
  }

  const sigma = SOFTEN_SIGMA * short * Math.sqrt((SOFTEN_MIX * soften) / 100)

  return (sigma / effectShare('blur', 'blurSigma')) * 100
}

/**
 * Film and soften of a grade as effects of the timeline, as strong as the Grade tool makes them.
 * Its vignette has a shape of its own, see `gradeCorners`.
 */
export function gradeMarks(engine: EngineGrade, size: PixelSize | null): GradeMark[] {
  const share = engine.strength / 100

  const marks: GradeMark[] = [
    { id: 'blur', amount: softenAmount(engine.soften * share, size) },
    { id: 'halation', amount: engine.halation * share * HALATION_SHARE },
    { id: 'glow', amount: engine.bloom * share * BLOOM_SHARE },
    { id: 'grain', amount: engine.grain * share * GRAIN_SHARE },
  ]

  return marks.filter((mark) => {
    return mark.amount > 0
  })
}
