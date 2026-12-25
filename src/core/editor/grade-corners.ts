import { isNil } from 'lodash-es'

import { engineGradeOf, type Grade } from '../grade/grade'
import type { PixelSize } from '../media/geometry'
import { EDGE_ANGLE } from './effects'
import { seconds } from './export-text'

/** The Grade tool changes the corners in linear light. */
export const CORNER_GAMMA = 2.2

/** Side of the square the mask is drawn in. A square one gets oval when it is scaled. */
const MASK_SIDE = 512

/**
 * How much light the corners lose with the vignette of a grade, 0 to 1. Below 0 they gain it.
 * The vignette effect of the timeline has another shape, so it can not stand in for this one.
 */
export function gradeCorners(grade: Grade | null): number {
  if (isNil(grade)) {
    return 0
  }

  const { vignette, strength } = engineGradeOf(grade)
  const amount = (vignette * strength) / 100
  const share = amount > 0 ? 0.0075 : 0.006

  return amount * share
}

interface CornerStepParams {
  corners: number
  size: PixelSize
  index: number
}

/**
 * The same corners as in the preview. The vignette filter only measures the distance from the
 * middle here, and the table turns it into the curve of the Grade tool.
 */
export function cornerStep(params: CornerStepParams): string {
  const { corners, size, index } = params
  const full = (1 - corners) ** (1 / CORNER_GAMMA)
  const reach = `pow(acos(pow(min(val,255)/255,0.25))/${EDGE_ANGLE},2)`
  const edge = `clip((${reach}-0.25)/0.75,0,1)`
  const bend = `pow(${edge},2)*(3-2*${edge})`
  const light = `pow(1-${seconds(corners)}*${bend},${seconds(1 / CORNER_GAMMA)})`
  const weight = `'255*(1-${light})/${seconds(1 - full)}'`
  const gain = `'val*${seconds(full)}'`

  const mask = [
    `color=c=white:s=${MASK_SIDE}x${MASK_SIDE}:r=10:d=0.1`,
    'format=rgb24',
    `vignette=angle=${EDGE_ANGLE}:dither=0`,
    `lutrgb=r=${weight}:g=${weight}:b=${weight}`,
    `scale=${size.width}:${size.height}`,
    'format=gbrp',
  ].join(',')

  return `split[ca${index}][cb${index}];[cb${index}]lutrgb=r=${gain}:g=${gain}:b=${gain}[cc${index}];${mask}[cm${index}];[ca${index}][cc${index}][cm${index}]maskedmerge`
}
