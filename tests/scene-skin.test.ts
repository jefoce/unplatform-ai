import fs from 'node:fs'
import path from 'node:path'

import { Matrix4 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import { REST_PLACES } from '../src/core/scene/body-places'
import type { Vec3 } from '../src/core/scene/camera-moves'
import { type CharacterBody, CharacterBodySchema, poseAt } from '../src/core/scene/character-body'
import { faceAt, jawOver } from '../src/core/scene/face-motion'
import { dragPull, PULL_HANDLES } from '../src/core/scene/face-pulls'
import { musclePart, softPart, withExpression } from '../src/core/scene/face-stretches'
import { SOFT_NAMES } from '../src/core/scene/face-warps'
import { STANDING } from '../src/core/scene/pose-builder'
import { type FaceWeights, FaceWeightsSchema } from '../src/core/scene/scene-preset'
import {
  gripPulls,
  NO_LAG,
  PULL_POINTS,
  type SkinField,
  skinFieldOf,
} from '../src/core/scene/skin-field'
import { fleshLag, softFace } from '../src/core/scene/skin-physics'
import { withReactions } from '../src/core/scene/skin-reactions'
import { warpPoint } from '../src/core/scene/skin-warp'
import { lengthVec, subVec } from '../src/core/scene/vector'
import { handsOnHead, headMatrix } from '../src/features/scene/hand-touch'
import { Rig } from '../src/features/scene/rig'
import { cheekSqueeze, lipPull } from './helpers/stretch-takes'

const CLIP = 5
const TOP: Vec3 = [0, 1.66, 0.037]
const NECK: Vec3 = [0.03, 1.42, 0.02]
const TEETH: Vec3 = [0.02, 1.497, 0.12]

const WARPS = SOFT_NAMES.filter((name) => {
  return name.startsWith('warp')
})

let rig: Rig

beforeAll(async () => {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')

  rig = new Rig(scene)
})

function moment(seconds: number) {
  return { seconds, at: seconds / CLIP, clipSeconds: CLIP }
}

function bodyOf(...faces: [seconds: number, weights: FaceWeights][]): CharacterBody {
  return {
    poseKeys: [{ at: 0, pose: STANDING }],
    faceKeys: faces.map(([seconds, weights]) => {
      return { at: seconds / CLIP, weights }
    }),
    faceLoop: 'none',
    isBlinking: false,
  }
}

function tipsAt(body: CharacterBody, seconds: number) {
  rig.solve(poseAt(body, seconds / CLIP))

  return handsOnHead(rig, headMatrix(rig, new Matrix4()))
}

function skin(point: Vec3, field: SkinField): Vec3 {
  return warpPoint(point, { field, isSkin: true })
}

describe('stretched head', () => {
  it('leaves a normal head exactly as it is', () => {
    const field = skinFieldOf({})

    for (const point of [TOP, NECK, TEETH, ...Object.values(PULL_POINTS)]) {
      expect(lengthVec(subVec(skin(point, field), point))).toBeLessThan(1e-9)
    }
  })

  it('never moves the neck, where the head meets the body', () => {
    for (const name of WARPS) {
      const moved = lengthVec(subVec(skin(NECK, skinFieldOf({ [name]: 1 })), NECK))

      expect(moved, name).toBeLessThan(0.004)
    }
  })

  it('gets taller and flatter', () => {
    expect(skin(TOP, skinFieldOf({ warpTall: 1 }))[1]).toBeGreaterThan(1.78)
    expect(skin(TOP, skinFieldOf({ warpFlat: 1 }))[1]).toBeLessThan(1.57)
  })

  it('keeps the teeth in place when a lip is pulled, and brings the lip to the hand', () => {
    const field = skinFieldOf({ pullMouthLeftX: 0.6 })
    const corner = skin(PULL_POINTS.MouthLeft, field)

    expect(corner[0] - PULL_POINTS.MouthLeft[0]).toBeCloseTo(0.072, 3)
    expect(warpPoint(TEETH, { field, isSkin: false })).toEqual(TEETH)

    const other = subVec(skin(PULL_POINTS.MouthRight, field), PULL_POINTS.MouthRight)

    expect(lengthVec(other)).toBeLessThan(0.012)
  })

  it('never pulls a lip over the eye', () => {
    const lid: Vec3 = [0.03, 1.563, 0.1262]
    const moved = skin(lid, skinFieldOf({ pullMouthLeftX: 1, pullMouthLeftY: 0.6 }))

    expect(lengthVec(subVec(moved, lid))).toBeLessThan(0.001)
  })

  it('never dents the skull', () => {
    const temple: Vec3 = [0.07, 1.63, 0.05]
    const field = { ...skinFieldOf({}), touches: [{ center: temple, radius: 0.03 }] }

    expect(lengthVec(subVec(skin(temple, field), temple))).toBeLessThan(0.0015)
  })

  it('dents under a palm and only there', () => {
    const field = skinFieldOf({})

    field.touches = [{ center: [0.075, 1.505, 0.083], radius: 0.032 }]

    const cheek: Vec3 = [0.058, 1.505, 0.083]
    const far: Vec3 = [-0.058, 1.505, 0.083]

    expect(skin(cheek, field)[0]).toBeLessThan(0.05)
    expect(lengthVec(subVec(skin(far, field), far))).toBeLessThan(0.0005)
  })
})

describe('skin springs', () => {
  const body = bodyOf([0, {}], [2, { warpTall: 1 }], [4, { warpTall: 1 }])

  function tallAt(seconds: number): number {
    return softFace(body, moment(seconds)).warpTall ?? 0
  }

  it('rests before, swings past the goal, and settles on it', () => {
    const values = Array.from({ length: 40 }, (_, step) => {
      return tallAt(1.7 + step * 0.04)
    })

    expect(Math.abs(tallAt(1))).toBeLessThan(0.001)
    expect(Math.max(...values)).toBeGreaterThan(1.15)
    expect(Math.max(...values)).toBeLessThan(1.6)
    expect(tallAt(2)).toBeGreaterThan(0.75)
    expect(tallAt(3.6)).toBeCloseTo(1, 1)
  })

  it('gives the same frame in any order, so scrubbing and saving match', () => {
    const later = tallAt(2.3)

    tallAt(4)
    tallAt(0.1)
    expect(tallAt(2.3)).toBe(later)
  })

  it('holds a single key without any motion', () => {
    const still = bodyOf([0, { warpNose: 0.7 }])

    expect(softFace(still, moment(3)).warpNose).toBe(0.7)

    expect(fleshLag(still, { moment: moment(3), jawAt: jawOver(still, CLIP) }).turn).toEqual(
      NO_LAG.turn,
    )
  })

  it('lets flesh trail behind a turning head and catch up', () => {
    const turning: CharacterBody = {
      ...body,
      poseKeys: [
        { at: 0, pose: STANDING },
        { at: 0.2, pose: { ...STANDING, turns: { head: [0, 40, 0] } } },
        { at: 1, pose: { ...STANDING, turns: { head: [0, 40, 0] } } },
      ],
    }

    const lagAt = (seconds: number): number => {
      const jawAt = jawOver(turning, CLIP)

      return fleshLag(turning, { moment: moment(seconds), jawAt }).turn[1]
    }

    expect(lagAt(0.5)).toBeLessThan(-0.01)
    expect(Math.abs(lagAt(4))).toBeLessThan(0.002)
  })
})

describe('hands on the face', () => {
  it('knows where the mannequin has its joints', () => {
    for (const [bone, place] of Object.entries(REST_PLACES)) {
      expect(
        rig
          .restPlace(bone)
          .toArray()
          .map((value, axis) => {
            return Math.abs(value - (place[axis] ?? 0))
          })
          .every((off) => {
            return off < 0.001
          }),
        bone,
      ).toBe(true)
    }
  })

  it('hooks the lip corner before it pulls, and stretches it far', () => {
    const body = lipPull(CLIP)

    const held = body.faceKeys.filter((key) => {
      return key.weights.gripMouthRight === 1
    })

    const [first, second] = held

    const start = tipsAt(body, (first?.at ?? 0) * CLIP).tips.right
    const end = tipsAt(body, (second?.at ?? 0) * CLIP).tips.right

    expect(lengthVec(subVec(start ?? TOP, PULL_POINTS.MouthRight))).toBeLessThan(0.02)
    expect(lengthVec(subVec(end ?? TOP, PULL_POINTS.MouthRight))).toBeGreaterThan(0.06)
  })

  it('squeezes the cheeks and pushes the lips forward', () => {
    const { touches } = tipsAt(cheekSqueeze(CLIP), 2.3)
    const field = { ...skinFieldOf({}), touches }

    expect(withReactions({}, field).mouthPucker).toBeGreaterThan(0.1)
    expect(skin([0.058, 1.505, 0.083], field)[0]).toBeLessThan(0.054)
  })

  it('cannot hold skin with a hand that is not there', () => {
    expect(gripPulls({ gripMouthLeft: 1 }, { left: null, right: null })).toEqual([])
  })
})

describe('stretch in the scene file', () => {
  it('stores hands on the face and every effect', () => {
    for (const body of [lipPull(CLIP), cheekSqueeze(CLIP)]) {
      expect(CharacterBodySchema.safeParse(body).success).toBe(true)
    }

    for (const name of WARPS) {
      expect(FaceWeightsSchema.safeParse({ [name]: 1 }).success, name).toBe(true)
    }
  })

  it('takes negative numbers only for pulls', () => {
    expect(FaceWeightsSchema.safeParse({ pullNoseX: -1 }).success).toBe(true)
    expect(FaceWeightsSchema.safeParse({ warpNose: -1 }).success).toBe(false)
    expect(FaceWeightsSchema.safeParse({ jawOpen: -0.1 }).success).toBe(false)
  })

  it('keeps the expression and the stretch apart', () => {
    const face: FaceWeights = { jawOpen: 0.5, warpTall: 1 }

    expect(musclePart(face)).toEqual({ jawOpen: 0.5 })
    expect(softPart(face)).toEqual({ warpTall: 1 })
    expect(withExpression(face, { mouthPucker: 1 })).toEqual({ mouthPucker: 1, warpTall: 1 })
    expect(withExpression(face, { warpFlat: 1 })).toEqual({ warpFlat: 1 })
  })

  it('pulls both sides as mirror images, inside the limits', () => {
    const [handle] = PULL_HANDLES

    if (!handle) {
      throw new Error('No handles')
    }

    const face = dragPull({ weights: {}, handle, by: [0.03, 0.012, 0], isMirrored: true })

    expect(face.pullMouthLeftX).toBeCloseTo(0.25)
    expect(face.pullMouthRightX).toBeCloseTo(-0.25)
    expect(face.pullMouthRightY).toBeCloseTo(0.1)

    const far = dragPull({ weights: {}, handle, by: [9, 0, 0], isMirrored: false })

    expect(FaceWeightsSchema.safeParse(far).success).toBe(true)
  })

  it('leaves faces without stretch as they were', () => {
    const face = faceAt(bodyOf([0, { mouthPucker: 0.4 }]), moment(1))

    expect(face.mouthPucker).toBe(0.4)

    expect(
      Object.keys(face).some((name) => {
        return name.startsWith('warp')
      }),
    ).toBe(false)
  })
})
