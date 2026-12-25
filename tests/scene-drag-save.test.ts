import { describe, expect, it } from 'vitest'

import { posedBody } from '../src/core/scene/body-at'
import { restedArms } from '../src/core/scene/body-contact'
import { armPlaces, legPlaces, LOWER_ARM, UPPER_ARM } from '../src/core/scene/body-places'
import type { BodyPose, HandSide } from '../src/core/scene/body-pose'
import { heldBody } from '../src/core/scene/body-rest'
import type { Vec3 } from '../src/core/scene/camera-moves'
import type { CharacterBody } from '../src/core/scene/character-body'
import { withinJoints } from '../src/core/scene/joint-limits'
import { freeLegs, legDepth } from '../src/core/scene/leg-contact'
import { solveLimb } from '../src/core/scene/limb-solver'
import { clipMoment } from '../src/core/scene/object-motion'
import { change } from '../src/core/scene/pose-builder'
import { posePreset } from '../src/core/scene/pose-presets'
import { originTransform, type SceneObject } from '../src/core/scene/scene-object'
import { lengthVec, subVec } from '../src/core/scene/vector'

const CLIP = 5

/** What the pointer, the save and the next picture do with a pose, one after the other. */
function savedAndShown(dragged: BodyPose, moving: HandSide): { saved: BodyPose; shown: BodyPose } {
  const free = freeLegs({ pose: withinJoints(dragged), build: undefined, moving })
  const rested = restedArms({ pose: free, build: undefined, moving })
  const saved = heldBody({ pose: withinJoints(rested), build: undefined, moving })

  const body: CharacterBody = {
    poseKeys: [{ at: 0, pose: saved }],
    faceKeys: [{ at: 0, weights: {} }],
    faceLoop: 'none',
    isBlinking: false,
  }

  const still = { ...originTransform([0, 0, 0]), at: 0 }

  const object: SceneObject = {
    ...{ id: 'person', itemId: 'mannequin', color: 'grey', keys: [still] },
    ...{ isSmooth: false, isFacingPath: false, loop: 'none' },
    body,
  }

  return { saved, shown: posedBody({ object, body, moment: clipMoment(0, CLIP) }).pose }
}

describe('saving a dragged pose', () => {
  const targets: Vec3[] = [-0.3, -0.1, 0.1, 0.3].flatMap((x) => {
    return [
      [x, 1, 0.1],
      [x, 1.1, 0.25],
      [x, 1.3, 0.35],
    ]
  })

  it.each(['left', 'right'] as const)('leaves the other wrist alone, %s hand', (side) => {
    const other = side === 'left' ? 'right' : 'left'
    const end = side === 'left' ? 'l' : 'r'

    for (const id of ['arms-crossed', 'pray', 'sit', 'stand']) {
      const { pose } = posePreset(id)

      for (const target of targets) {
        const { upper, lower } = solveLimb({
          root: armPlaces(pose, side).shoulder,
          target,
          upper: pose.limbs[`upperarm_${end}`],
          lower: pose.limbs[`lowerarm_${end}`],
          upperLength: UPPER_ARM,
          lowerLength: LOWER_ARM,
          bend: [0, -0.3, -1],
        })

        const { saved, shown } = savedAndShown(
          change(pose, {
            limbs: {
              [`upperarm_${end}`]: upper,
              [`lowerarm_${end}`]: lower,
              [`hand_${end}`]: lower,
            },
          }),
          side,
        )

        const start = armPlaces(pose, other).wrist

        expect(shown, `${id} ${String(target)}`).toBe(saved)

        expect(
          lengthVec(subVec(armPlaces(shown, other).wrist, start)),
          `${id} ${String(target)}`,
        ).toBeLessThan(0.001)
      }
    }
  })

  it.each(['left', 'right'] as const)('leaves the other foot alone, %s leg', (side) => {
    const other = side === 'left' ? 'right' : 'left'
    const end = side === 'left' ? 'l' : 'r'
    const inward = side === 'left' ? -1 : 1

    for (const id of ['stand', 'sit', 'kneel']) {
      const { pose } = posePreset(id)

      for (const x of [0.1, 0.25, 0.4]) {
        const { saved, shown } = savedAndShown(
          change(pose, {
            limbs: {
              [`thigh_${end}`]: [inward * x, -0.8, 0.6],
              [`calf_${end}`]: [inward * x, -0.9, 0],
            },
          }),
          side,
        )

        expect(shown, `${id} ${String(x)}`).toBe(saved)
        expect(legPlaces(shown, other).ankle).toEqual(legPlaces(pose, other).ankle)
        expect(legDepth(shown), `${id} ${String(x)}`).toBeLessThan(0.005)
      }
    }
  })
})
