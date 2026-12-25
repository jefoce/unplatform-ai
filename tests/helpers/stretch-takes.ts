import type { HandSide } from '../../src/core/scene/body-pose'
import type { CharacterBody } from '../../src/core/scene/character-body'
import { type HandReach, reach } from '../../src/core/scene/hand-reach'
import { FLAT_HAND, POINTING, STANDING } from '../../src/core/scene/pose-builder'
import type { FaceWeights } from '../../src/core/scene/scene-preset'

/** The index finger does not point the way of the hand. Each `tip` below makes up for that. */

/** Index finger hooked into the mouth corner, `out` meters away from the teeth. */
function hook(side: HandSide, out: number): HandReach {
  return {
    side,
    tip: [0.0125 + out, 1.461 - out * 0.06, 0.1425 + out * 0.12],
    point: [-0.86, 0.12, -0.42],
    fingers: POINTING,
    twist: -120,
  }
}

/** Flat hand on the cheek, `press` meters deep. */
function palm(side: HandSide, press: number): HandReach {
  // The palm turns to the cheek on the way in.
  const twist = 18 + press * 450

  return {
    side,
    tip: [0.094 - press, 1.625, 0.07],
    point: [-0.06, 1, -0.12],
    fingers: FLAT_HAND,
    twist,
  }
}

const HANDS_ON: readonly HandReach[] = [palm('left', 0.008), palm('right', 0.008)]
const HANDS_DEEP: readonly HandReach[] = [palm('left', 0.028), palm('right', 0.028)]

/** What hands and face do at one second of the clip. */
interface Hold {
  seconds: number
  hands: readonly HandReach[]
  weights: FaceWeights
}

/** A standing person whose hands reach for the face, as a user would pose it. */
function takeOf(clipSeconds: number, holds: readonly Hold[]): CharacterBody {
  return {
    poseKeys: holds.map(({ seconds, hands }) => {
      return { at: seconds / clipSeconds, pose: hands.reduce(reach, STANDING) }
    }),
    faceKeys: holds.map(({ seconds, weights }) => {
      return { at: seconds / clipSeconds, weights }
    }),
    faceLoop: 'none',
    isBlinking: false,
  }
}

/** The right hand hooks the mouth corner and pulls it far out. */
export function lipPull(clipSeconds: number): CharacterBody {
  return takeOf(clipSeconds, [
    { seconds: 0, hands: [hook('right', 0)], weights: {} },
    { seconds: 1.5, hands: [hook('right', 0.004)], weights: { gripMouthRight: 1 } },
    { seconds: 2.1, hands: [hook('right', 0.075)], weights: { gripMouthRight: 1 } },
  ])
}

/** Both palms press the cheeks. */
export function cheekSqueeze(clipSeconds: number): CharacterBody {
  return takeOf(clipSeconds, [
    { seconds: 0, hands: HANDS_ON, weights: {} },
    { seconds: 1.9, hands: HANDS_DEEP, weights: {} },
  ])
}
