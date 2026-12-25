import { clamp, omitBy } from 'lodash-es'

import type { FaceName } from './face-warps'
import type { FaceWeights } from './scene-preset'

/** One slider. Right of the middle moves the `more` shapes, left the `less` shapes. */
export interface FaceControl {
  id: string
  title: string
  more: readonly FaceName[]
  less: readonly FaceName[]
}

export interface FaceControlGroup {
  title: string
  controls: FaceControl[]
}

type ControlRow = [id: string, title: string, more: readonly FaceName[], less?: readonly FaceName[]]

function control([id, title, more, less = []]: ControlRow): FaceControl {
  return { id, title, more, less }
}

/** The 52 face shapes as few sliders. Every shape a person would move on purpose is here. */
export const FACE_CONTROLS: readonly FaceControlGroup[] = [
  {
    title: 'Brows',
    controls: [
      control([
        'brows',
        'Raise, lower',
        ['browOuterUpLeft', 'browOuterUpRight', 'browInnerUp'],
        ['browDownLeft', 'browDownRight'],
      ]),
      control(['brow-inner', 'Worry', ['browInnerUp']]),
    ],
  },
  {
    title: 'Eyes',
    controls: [
      control([
        'eyes-open',
        'Wide, closed',
        ['eyeWideLeft', 'eyeWideRight'],
        ['eyeBlinkLeft', 'eyeBlinkRight'],
      ]),
      control(['squint', 'Squint', ['eyeSquintLeft', 'eyeSquintRight']]),
      control([
        'look-side',
        'Look left, right',
        ['eyeLookOutLeft', 'eyeLookInRight'],
        ['eyeLookInLeft', 'eyeLookOutRight'],
      ]),
      control([
        'look-up',
        'Look up, down',
        ['eyeLookUpLeft', 'eyeLookUpRight'],
        ['eyeLookDownLeft', 'eyeLookDownRight'],
      ]),
    ],
  },
  {
    title: 'Mouth',
    controls: [
      control([
        'smile',
        'Smile, frown',
        ['mouthSmileLeft', 'mouthSmileRight'],
        ['mouthFrownLeft', 'mouthFrownRight'],
      ]),
      control(['open', 'Open', ['jawOpen']]),
      control([
        'width',
        'Wide, pucker',
        ['mouthStretchLeft', 'mouthStretchRight'],
        ['mouthPucker'],
      ]),
      control([
        'teeth',
        'Show teeth',
        ['mouthUpperUpLeft', 'mouthUpperUpRight', 'mouthLowerDownLeft', 'mouthLowerDownRight'],
      ]),
      control([
        'press',
        'Press lips',
        ['mouthPressLeft', 'mouthPressRight', 'mouthRollLower', 'mouthRollUpper'],
      ]),
      control(['mouth-side', 'Mouth left, right', ['mouthLeft'], ['mouthRight']]),
      control(['jaw-side', 'Jaw left, right', ['jawLeft'], ['jawRight']]),
      control(['tongue', 'Tongue', ['tongueOut']]),
    ],
  },
  {
    title: 'Cheeks and nose',
    controls: [
      control(['cheeks', 'Puff, lift', ['cheekPuff'], ['cheekSquintLeft', 'cheekSquintRight']]),
      control(['nose', 'Wrinkle nose', ['noseSneerLeft', 'noseSneerRight']]),
    ],
  },
]

function strongest(weights: FaceWeights, shapes: readonly FaceName[]): number {
  return Math.max(
    0,
    ...shapes.map((shape) => {
      return weights[shape] ?? 0
    }),
  )
}

/** Slider position, -1 to 1. */
export function controlValue(weights: FaceWeights, item: FaceControl): number {
  const less = strongest(weights, item.less)

  // Shared shapes, such as the inner brow, must not read as the opposite side.
  if (less > 0) {
    return -less
  }

  return strongest(weights, item.more)
}

interface SetControlParams {
  weights: FaceWeights
  item: FaceControl
  value: number
}

export function setControl(params: SetControlParams): FaceWeights {
  const { weights, item, value } = params
  const next: FaceWeights = { ...weights }

  for (const shape of item.less) {
    next[shape] = clamp(-value, 0, 1)
  }

  for (const shape of item.more) {
    next[shape] = clamp(value, 0, 1)
  }

  return omitBy(next, (weight) => {
    return weight === 0
  })
}

/** Head effects as sliders, below the ready ones. */
export const STRETCH_CONTROLS: readonly FaceControlGroup[] = [
  {
    title: 'Stretch',
    controls: [
      control(['tall', 'Tall, flat', ['warpTall'], ['warpFlat']]),
      control(['swirl', 'Swirl left, right', ['warpSwirlLeft'], ['warpSwirlRight']]),
      control(['cone', 'Cone', ['warpCone']]),
      control(['alien', 'Wide skull', ['warpAlien']]),
      control(['eye-left', 'Left eye', ['warpEyeLeft']]),
      control(['eye-right', 'Right eye', ['warpEyeRight']]),
      control(['cheek-left', 'Left cheek', ['warpCheekLeft']]),
      control(['cheek-right', 'Right cheek', ['warpCheekRight']]),
      control(['nose-long', 'Nose', ['warpNose']]),
      control(['ears', 'Ears', ['warpEarLeft', 'warpEarRight']]),
      control(['chin-big', 'Chin', ['warpChin']]),
      control(['lips-big', 'Lips', ['warpLips']]),
    ],
  },
  {
    title: 'Finger holds the skin',
    controls: [
      control(['grip-mouth-left', 'Left mouth corner', ['gripMouthLeft']]),
      control(['grip-mouth-right', 'Right mouth corner', ['gripMouthRight']]),
      control(['grip-cheek-left', 'Left cheek', ['gripCheekLeft']]),
      control(['grip-cheek-right', 'Right cheek', ['gripCheekRight']]),
      control(['grip-nose-left', 'Nose, left hand', ['gripNoseLeft']]),
      control(['grip-nose-right', 'Nose, right hand', ['gripNoseRight']]),
    ],
  },
]
