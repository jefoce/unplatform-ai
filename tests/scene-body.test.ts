import { sortBy } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { BODY_MOTIONS, type BodyMotion } from '../src/core/scene/body-motions'
import {
  type BodyPose,
  mirrorPose,
  poseFromNumbers,
  poseNumbers,
} from '../src/core/scene/body-pose'
import type { Vec3 } from '../src/core/scene/camera-moves'
import {
  type CharacterBody,
  CharacterBodySchema,
  hasOwnSteps,
  keyedFace,
  poseAt,
} from '../src/core/scene/character-body'
import { EXPRESSION_PRESETS } from '../src/core/scene/expression-presets'
import { controlValue, FACE_CONTROLS, setControl } from '../src/core/scene/face-controls'
import { faceAt } from '../src/core/scene/face-motion'
import { gaitPose, WALK } from '../src/core/scene/gait'
import { curveAt, retimeKey } from '../src/core/scene/key-track'
import { solveLimb } from '../src/core/scene/limb-solver'
import { applyMotion } from '../src/core/scene/motion-keys'
import { change, STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS, posePreset } from '../src/core/scene/pose-presets'
import { addVec, lengthVec, scaleVec, subVec } from '../src/core/scene/vector'

function bodyOf(...poses: BodyPose[]): CharacterBody {
  return {
    poseKeys: poses.map((pose, index) => {
      return { at: index / Math.max(1, poses.length - 1), pose }
    }),
    faceKeys: [{ at: 0, weights: {} }],
    faceLoop: 'none',
    isBlinking: false,
  }
}

function motion(id: string): BodyMotion {
  const found = BODY_MOTIONS.find((candidate) => {
    return candidate.id === id
  })

  if (!found) {
    throw new Error(`No motion ${id}`)
  }

  return found
}

describe('key curve', () => {
  const keys: [number, number[]][] = [
    [0, [0]],
    [0.4, [1]],
    [0.6, [1]],
    [1, [0.2]],
  ]

  it('passes its keys, holds between equal ones and never overshoots', () => {
    for (const [at, [value]] of keys) {
      expect(curveAt({ keys, at })[0]).toBeCloseTo(value ?? 0)
    }

    expect(curveAt({ keys, at: 0.5 })[0]).toBeCloseTo(1)

    for (let step = 0; step <= 100; step += 1) {
      const value = curveAt({ keys, at: step / 100 })[0] ?? -1

      expect(value).toBeGreaterThanOrEqual(-1e-9)
      expect(value).toBeLessThanOrEqual(1 + 1e-9)
    }
  })

  it('moves a key in time but never past its neighbour', () => {
    const track = [{ at: 0 }, { at: 0.5 }, { at: 1 }]

    expect(retimeKey({ keys: track, from: 0.5, to: 0.7 })[1]?.at).toBeCloseTo(0.7)
    expect(retimeKey({ keys: track, from: 0.5, to: 3 })[1]?.at).toBeLessThan(1)
    expect(retimeKey({ keys: track, from: 0, to: -1 })[0]?.at).toBe(0)
  })
})

describe('body pose', () => {
  it('survives the trip through numbers', () => {
    for (const { id, pose } of POSE_PRESETS) {
      const numbers = poseNumbers(pose)

      expect(poseNumbers(poseFromNumbers(numbers)), id).toEqual(numbers)
    }
  })

  it('mirrors twice into the same pose', () => {
    for (const { id, pose } of POSE_PRESETS) {
      expect(poseNumbers(mirrorPose(mirrorPose(pose))), id).toEqual(poseNumbers(pose))
    }
  })

  it('swings an arm around the shoulder, never through it', () => {
    const body = bodyOf(STANDING, posePreset('cheer').pose)

    for (let step = 0; step <= 20; step += 1) {
      const { upperarm_l: arm } = poseAt(body, step / 20).limbs

      expect(lengthVec(arm)).toBeGreaterThan(0.5)
    }

    expect(poseAt(body, 0.5).limbs.upperarm_l[0]).toBeGreaterThan(0.5)
  })
})

describe('limb solver', () => {
  const base = { root: [0, 0, 0] as Vec3, upperLength: 0.3, lowerLength: 0.25 }

  it('reaches a target in range and keeps the bend side', () => {
    const target: Vec3 = [0.1, -0.3, 0.2]

    const solved = solveLimb({
      ...base,
      target,
      upper: [0, -1, -0.5],
      lower: [0, -1, 0.5],
      bend: [0, 0, -1],
    })

    const elbow = scaleVec(solved.upper, base.upperLength)
    const wrist = addVec(elbow, scaleVec(solved.lower, base.lowerLength))

    expect(lengthVec(subVec(wrist, target))).toBeLessThan(1e-6)
    expect(elbow[2]).toBeLessThan(target[2] / 2)
  })

  it('bends the knee of a straight leg forward, also when the foot goes to the side', () => {
    const solved = solveLimb({
      ...base,
      target: [0.3, -0.25, 0],
      upper: [0.05, -1, 0.04],
      lower: [0.04, -1, -0.03],
      bend: [0, 0.2, 1],
    })

    expect(solved.upper[2]).toBeGreaterThan(0.3)
  })

  it('points a straight limb at a target out of range', () => {
    const solved = solveLimb({
      ...base,
      target: [5, 0, 0],
      upper: [1, 0, 0],
      lower: [1, 0, 0],
      bend: [0, 0, -1],
    })

    expect(solved.upper[0]).toBeGreaterThan(0.99)
    expect(solved.lower[0]).toBeGreaterThan(0.99)
  })
})

describe('body motions', () => {
  it.each([3, 5, 8, 10])('writes valid keys for every motion in a %i s clip', (clipSeconds) => {
    for (const item of BODY_MOTIONS) {
      for (const at of [0, 0.5, 1]) {
        const body = applyMotion({ body: bodyOf(STANDING), motion: item, at, clipSeconds })

        const times = body.poseKeys.map((key) => {
          return key.at
        })

        expect(CharacterBodySchema.safeParse(body).success, item.id).toBe(true)
        expect(body.poseKeys.length, item.id).toBeGreaterThan(1)

        expect(times, item.id).toEqual(sortBy(times))
      }
    }
  })

  it('waves with one arm while the rest keeps sitting', () => {
    const sit = posePreset('sit').pose
    const body = applyMotion({ body: bodyOf(sit), motion: motion('wave'), at: 0, clipSeconds: 5 })

    for (const { pose } of body.poseKeys) {
      expect(pose.limbs.thigh_l).toEqual(sit.limbs.thigh_l)
      expect(pose.limbs.upperarm_l).toEqual(sit.limbs.upperarm_l)
      expect(pose.limbs.upperarm_r).not.toEqual(sit.limbs.upperarm_r)
    }

    expect(hasOwnSteps(body)).toBe(false)
  })

  it('keeps what happens before the playhead', () => {
    const first = applyMotion({
      body: bodyOf(STANDING),
      motion: motion('sit-down'),
      at: 0,
      clipSeconds: 5,
    })

    const both = applyMotion({ body: first, motion: motion('clap'), at: 0.5, clipSeconds: 5 })

    expect(both.poseKeys.slice(0, 3)).toEqual(first.poseKeys)
    expect(both.poseKeys.at(-1)?.pose.limbs.thigh_l).toEqual(posePreset('sit').pose.limbs.thigh_l)
  })
})

describe('walking', () => {
  it('steps with legs that stand and leaves sitting legs and raised arms alone', () => {
    const quarter = { style: WALK, cycle: 0.25, strength: 1 }
    const wave = gaitPose({ ...quarter, base: posePreset('wave').pose })
    const sit = posePreset('sit').pose

    expect(wave.limbs.thigh_l[2]).toBeGreaterThan(0.2)
    expect(wave.limbs.thigh_r[2]).toBeLessThan(-0.2)
    expect(wave.limbs.upperarm_r).toEqual(posePreset('wave').pose.limbs.upperarm_r)
    expect(gaitPose({ ...quarter, base: sit })).toBe(sit)
    expect(gaitPose({ ...quarter, strength: 0, base: STANDING })).toBe(STANDING)
  })

  it('knows when keys already move the legs', () => {
    expect(hasOwnSteps(bodyOf(STANDING, posePreset('sit').pose))).toBe(true)
    expect(hasOwnSteps(bodyOf(STANDING, change(STANDING, { lift: 1 })))).toBe(false)
  })
})

describe('face', () => {
  const smile = EXPRESSION_PRESETS[1]?.weights ?? {}

  it('holds an expression and then changes quickly', () => {
    const body: CharacterBody = {
      ...bodyOf(STANDING),
      faceKeys: [
        { at: 0, weights: {} },
        { at: 1, weights: smile },
      ],
    }

    const at = (share: number) => {
      return keyedFace(body, { at: share, clipSeconds: 4 })
    }

    // Holds the first face, then changes within half a second.
    expect(at(0)).toEqual({})
    expect(at(0.8)).toEqual({})
    expect(at(0.95).mouthSmileLeft).toBeGreaterThan(0.1)
    expect(at(0.95).mouthSmileLeft).toBeLessThan(smile.mouthSmileLeft ?? 0)
    expect(at(1)).toEqual(smile)
  })

  it.each(['talk', 'laugh', 'sob', 'chew', 'dart'] as const)(
    'gives the same valid %s frame twice and does move',
    (faceLoop) => {
      const body: CharacterBody = { ...bodyOf(STANDING), faceLoop, isBlinking: true }
      const seen = new Set<string>()

      for (let frame = 0; frame < 240; frame += 1) {
        const moment = { at: frame / 239, seconds: frame / 24, clipSeconds: 10 }
        const face = faceAt(body, moment)

        expect(faceAt(body, moment)).toEqual(face)

        for (const weight of Object.values(face)) {
          expect(weight).toBeGreaterThanOrEqual(0)
          expect(weight).toBeLessThanOrEqual(1)
        }

        seen.add(JSON.stringify(face))
      }

      expect(seen.size).toBeGreaterThan(10)
    },
  )

  it('blinks at least twice in ten seconds', () => {
    const body: CharacterBody = { ...bodyOf(STANDING), isBlinking: true }
    let closed = 0
    let isOpen = true

    for (let frame = 0; frame < 240; frame += 1) {
      const face = faceAt(body, { at: 0, seconds: frame / 24, clipSeconds: 10 })
      const isClosed = (face.eyeBlinkLeft ?? 0) > 0.5

      if (isClosed && isOpen) {
        closed += 1
      }

      isOpen = !isClosed
    }

    expect(closed).toBeGreaterThanOrEqual(2)
  })

  it('reads back what a slider set', () => {
    for (const { controls } of FACE_CONTROLS) {
      for (const item of controls) {
        const value = item.less.length > 0 ? -0.6 : 0.6
        const weights = setControl({ weights: {}, item, value })

        expect(controlValue(weights, item), item.id).toBeCloseTo(value)
        expect(controlValue(setControl({ weights, item, value: 0.4 }), item)).toBeCloseTo(0.4)
      }
    }
  })
})
