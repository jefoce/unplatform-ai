import { clamp } from 'lodash-es'

import type { FaceWeights } from './scene-preset'

/** Where both eyes point, -1 to 1: right to left, down to up. */
export interface EyeTurn {
  side: number
  height: number
}

/** The shapes for the way each eye points. Two opposite ones are never on together. */
export function eyeShapes(left: EyeTurn, right: EyeTurn = left): FaceWeights {
  return {
    eyeLookOutLeft: clamp(left.side, 0, 1),
    eyeLookInLeft: clamp(-left.side, 0, 1),
    eyeLookInRight: clamp(right.side, 0, 1),
    eyeLookOutRight: clamp(-right.side, 0, 1),
    eyeLookUpLeft: clamp(left.height, 0, 1),
    eyeLookDownLeft: clamp(-left.height, 0, 1),
    eyeLookUpRight: clamp(right.height, 0, 1),
    eyeLookDownRight: clamp(-right.height, 0, 1),
  }
}

/** The eyes of a face, turned further. */
export function turnedEyes(face: FaceWeights, by: EyeTurn): FaceWeights {
  return eyeShapes({
    side: (face.eyeLookOutLeft ?? 0) - (face.eyeLookInLeft ?? 0) + by.side,
    height: (face.eyeLookUpLeft ?? 0) - (face.eyeLookDownLeft ?? 0) + by.height,
  })
}
