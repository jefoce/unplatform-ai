import { describe, expect, it } from 'vitest'

import { livingBody, movedBy } from '../src/core/scene/body-at'
import { BODY_MOTIONS } from '../src/core/scene/body-motions'
import { type BodyPose, BodyPoseSchema, mirrorPose, POSE_LIMBS } from '../src/core/scene/body-pose'
import { floorRaise } from '../src/core/scene/body-reach'
import type { CharacterBody } from '../src/core/scene/character-body'
import { clipMoment, transformAt } from '../src/core/scene/object-motion'
import { bridged, keyedPose } from '../src/core/scene/pose-bridge'
import { arms, change, leg, STANDING } from '../src/core/scene/pose-builder'
import { posePreset } from '../src/core/scene/pose-presets'
import { postureOf } from '../src/core/scene/posture'
import type { SceneObject } from '../src/core/scene/scene-object'
import { dotVec, unitVec } from '../src/core/scene/vector'

const SECONDS = 5

function named(id: string): BodyPose {
  return posePreset(id).pose
}

function bodyOf(from: BodyPose, to: BodyPose): CharacterBody {
  return {
    poseKeys: [
      { at: 0, pose: from },
      { at: 1, pose: to },
    ],
    faceKeys: [{ at: 0, weights: {} }],
    faceLoop: 'none',
    isBlinking: false,
    isBridged: true,
  }
}

function wayOf(from: BodyPose, to: BodyPose): string[] {
  const { clipSeconds } = clipMoment(0, SECONDS)

  const holds = bridged(bodyOf(from, to), clipSeconds).poseKeys.map(({ pose }) => {
    return postureOf(pose)
  })

  return holds.filter((hold, index) => {
    return hold !== holds[index - 1]
  })
}

/** Poses as somebody would bend them by hand: no names, odd angles. */
const ON_THE_BACK = change(named('lie-back'), {
  limbs: arms([0.9, 0.1, 0.4], [0.3, 0.2, 0.9]),
  turns: { pelvis: [-82, 25, 4] },
})

const PROUD = change(STANDING, {
  limbs: {
    ...arms([0.8, 0.5, 0.1], [0.4, 0.9, 0.1]),
    ...leg('l', [
      [0.3, -0.95, 0.1],
      [0.2, -0.95, -0.05],
    ]),
  },
  turns: { pelvis: [2, 25, 0], spine_02: [-8, 10, 0] },
})

describe('steps between two poses', () => {
  it('reads how a body is held up from any pose', () => {
    expect(postureOf(ON_THE_BACK)).toBe('back')
    expect(postureOf(PROUD)).toBe('stand')
    expect(postureOf(named('squat'))).toBe('squat')
    expect(postureOf(named('sit-crossed'))).toBe('chair')
    expect(postureOf(mirrorPose(named('one-knee')))).toBe('one-knee')
    expect(postureOf(named('sleep'))).toBe('side')
  })

  it('gets up over the ground and a knee, between poses made by hand', () => {
    expect(wayOf(ON_THE_BACK, PROUD)).toEqual(['back', 'floor', 'one-knee', 'stand'])
    expect(wayOf(named('fallen'), PROUD)).toEqual(['front', 'fours', 'kneel', 'one-knee', 'stand'])
    expect(wayOf(PROUD, named('kneel'))).toEqual(['stand', 'one-knee', 'kneel'])
  })

  it('never changes the two poses of the user', () => {
    const body = bodyOf(ON_THE_BACK, PROUD)

    expect(keyedPose(body, clipMoment(0, SECONDS))).toEqual(ON_THE_BACK)
    expect(keyedPose(body, clipMoment(1, SECONDS))).toEqual(PROUD)
  })

  it('adds nothing to poses that are close, quick, or switched off', () => {
    const { clipSeconds } = clipMoment(0, SECONDS)
    const off = { ...bodyOf(ON_THE_BACK, PROUD), isBridged: undefined }

    expect(wayOf(STANDING, named('wave'))).toEqual(['stand'])
    expect(bridged(bodyOf(ON_THE_BACK, PROUD), 0.6).poseKeys).toHaveLength(2)
    expect(bridged(off, clipSeconds)).toBe(off)

    for (const { steps, seconds } of BODY_MOTIONS) {
      const poseKeys = steps.map(([at, pose]) => {
        return { at, pose }
      })

      expect(bridged({ ...bodyOf(STANDING, STANDING), poseKeys }, seconds).poseKeys).toEqual(
        poseKeys,
      )
    }
  })

  it('moves without a jolt and stays a pose that can be saved', () => {
    const body = bodyOf(ON_THE_BACK, PROUD)
    let last = keyedPose(body, clipMoment(0, SECONDS))

    for (let frame = 1; frame <= 120; frame += 1) {
      const pose = keyedPose(body, clipMoment(frame / 120, SECONDS))

      expect(BodyPoseSchema.safeParse(pose).success).toBe(true)

      for (const limb of POSE_LIMBS) {
        const along = dotVec(unitVec(pose.limbs[limb]), unitVec(last.limbs[limb]))

        // Less than 25 degrees from one frame to the next.
        expect(along, `${limb} in frame ${String(frame)}`).toBeGreaterThan(0.9)
      }

      last = pose
    }
  })
})

function jumper(change: Partial<SceneObject> = {}): SceneObject {
  const still = { turnDeg: [0, 0, 0], scale: [1, 1, 1] }

  return {
    ...{ id: 'a', itemId: 'mannequin', color: 'grey', isSmooth: false, isCurved: true },
    ...{ isFacingPath: true, loop: 'none' },
    keys: [
      { at: 0, position: [0, 0, 0], ...still },
      { at: 0.4, position: [0, 0, 1.6], ...still, way: 'jump' },
    ],
    body: { ...bodyOf(STANDING, STANDING), poseKeys: [{ at: 0, pose: STANDING }] },
    ...change,
  } as SceneObject
}

/** Height of the hips over the floor, and of the lowest part of the body. */
function heightsAt(object: SceneObject, frame: number): { hips: number; low: number } {
  const moment = clipMoment(frame / 120, SECONDS)
  const { body } = object

  if (!body) {
    throw new Error('No person')
  }

  const { pose, offset } = livingBody({ object, body, moment })
  const low = movedBy(transformAt(object, moment), offset).position[1] + pose.lift

  return { low, hips: low + 0.8739 + floorRaise(pose) }
}

describe('a jumping person', () => {
  it('bends first, flies, and gives in the knees after landing', () => {
    const object = jumper()

    const frames = Array.from({ length: 60 }, (_value, frame) => {
      return heightsAt(object, frame)
    })

    const hips = frames.map((frame) => {
      return frame.hips
    })

    const top = hips.indexOf(Math.max(...hips))

    expect(hips[top]).toBeGreaterThan(1.2)
    expect(Math.min(...hips.slice(0, top))).toBeLessThan(0.78)
    expect(Math.min(...hips.slice(top))).toBeLessThan(0.78)
    expect(hips[50]).toBeGreaterThan(0.84)

    for (const [frame, { low }] of frames.entries()) {
      expect(low).toBeGreaterThan(-0.001)

      // No frame drops or lifts the hips faster than a jump can: 5 m/s.
      expect(Math.abs((hips[frame] ?? 0) - (hips[frame - 1] ?? hips[0] ?? 0))).toBeLessThan(0.21)
    }
  })
})
