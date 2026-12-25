import type { ExpressionPreset, FaceWeights } from './scene-preset'

type Name = [id: string, title: string]

export function expression([id, title]: Name, weights: FaceWeights): ExpressionPreset {
  return { type: 'expression', id, title, weights }
}

type PairedShape =
  | 'browDown'
  | 'browOuterUp'
  | 'cheekSquint'
  | 'eyeBlink'
  | 'eyeLookDown'
  | 'eyeLookUp'
  | 'eyeSquint'
  | 'eyeWide'
  | 'mouthDimple'
  | 'mouthFrown'
  | 'mouthLowerDown'
  | 'mouthPress'
  | 'mouthSmile'
  | 'mouthStretch'
  | 'mouthUpperUp'
  | 'noseSneer'

/** The same weight on the left and the right side of the face. */
export function both(weights: Partial<Record<PairedShape, number>>): FaceWeights {
  return Object.fromEntries(
    Object.entries(weights).flatMap(([shape, weight]) => {
      return [
        [`${shape}Left`, weight],
        [`${shape}Right`, weight],
      ]
    }),
  )
}
