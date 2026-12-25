import { isEmpty } from 'lodash-es'

import { isSoftName } from './face-warps'
import type { FaceWeights } from './scene-preset'

function pick(face: FaceWeights, isWanted: (name: string) => boolean): FaceWeights {
  return Object.fromEntries(
    Object.entries(face).filter(([name, weight]) => {
      return weight !== 0 && isWanted(name)
    }),
  )
}

/** Stretch effects of a face, without its expression. */
export function softPart(face: FaceWeights): FaceWeights {
  return pick(face, isSoftName)
}

/** The expression of a face, without stretch effects. */
export function musclePart(face: FaceWeights): FaceWeights {
  return pick(face, (name) => {
    return !isSoftName(name)
  })
}

/** Another expression on the same stretched head. One that has its own stretch brings it. */
export function withExpression(face: FaceWeights, expression: FaceWeights): FaceWeights {
  if (isEmpty(softPart(expression))) {
    return { ...musclePart(expression), ...softPart(face) }
  }

  return expression
}
