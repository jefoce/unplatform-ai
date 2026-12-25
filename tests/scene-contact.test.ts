import fs from 'node:fs'
import path from 'node:path'

import { MathUtils, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import { livingBody } from '../src/core/scene/body-at'
import { armDepth, bodySide, restedArms, restingArms } from '../src/core/scene/body-contact'
import { BODY_MOTIONS } from '../src/core/scene/body-motions'
import { armPlaces } from '../src/core/scene/body-places'
import type { BodyPose } from '../src/core/scene/body-pose'
import { restingBody } from '../src/core/scene/body-rest'
import type { Vec3 } from '../src/core/scene/camera-moves'
import { type CharacterBody, poseAt } from '../src/core/scene/character-body'
import { withinJoints } from '../src/core/scene/joint-limits'
import { freeLegs, legDepth } from '../src/core/scene/leg-contact'
import { solveLimb } from '../src/core/scene/limb-solver'
import { applyMotion } from '../src/core/scene/motion-keys'
import { clipMoment } from '../src/core/scene/object-motion'
import { change, STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS } from '../src/core/scene/pose-presets'
import { lengthVec, subVec } from '../src/core/scene/vector'
import { layHand } from '../src/features/scene/resting-hand'
import { Rig } from '../src/features/scene/rig'

const CLIP = 5

let rig: Rig

beforeAll(async () => {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')

  rig = new Rig(scene)
})

/** The left hand dragged to a place, as the pointer does it. */
function handAt(pose: BodyPose, target: Vec3): BodyPose {
  const { upper, lower } = solveLimb({
    root: armPlaces(pose, 'left').shoulder,
    target,
    upper: pose.limbs.upperarm_l,
    lower: pose.limbs.lowerarm_l,
    upperLength: 0.242,
    lowerLength: 0.2384,
    bend: [0, -0.3, -1],
  })

  return change(pose, { limbs: { upperarm_l: upper, lowerarm_l: lower, hand_l: lower } })
}

function deepest(pose: BodyPose): number {
  return armDepth(pose)
}

describe('arms on the body', () => {
  it('gives every ready pose clean arms, and picking one keeps it exactly', () => {
    for (const { id, pose } of POSE_PRESETS) {
      expect(deepest(pose), id).toBeLessThan(0.002)
      expect(restingArms(pose), id).toBe(pose)
    }
  })

  it('stops a hand that is dragged into the body, wherever it goes', () => {
    for (const y of [0.85, 0.95, 1.05, 1.15, 1.25]) {
      for (const x of [-0.12, -0.06, 0, 0.06, 0.12]) {
        const inside = handAt(STANDING, [x, y, 0.06])
        const freed = restingArms(inside)

        expect(deepest(inside), `${x} ${y}`).toBeGreaterThan(0.01)
        expect(deepest(freed), `${x} ${y}`).toBeLessThan(0.006)
      }
    }
  })

  it('keeps hands behind the back behind it, and hands in front in front', () => {
    for (const x of [0.12, 0.08, 0.04, 0, -0.05]) {
      const behind = restingArms(handAt(STANDING, [x, 0.98, -0.1]))
      const before = restingArms(handAt(STANDING, [x, 1, 0.13]))

      expect(armPlaces(behind, 'left').wrist[2], `behind ${x}`).toBeLessThan(-0.03)
      expect(armPlaces(before, 'left').wrist[2], `before ${x}`).toBeGreaterThan(0.08)
      expect(deepest(behind), `behind ${x}`).toBeLessThan(0.012)
    }
  })

  it('slides along the skin without jumps while the hand is dragged across', () => {
    let last: Vec3 | null = null

    for (let step = 0; step <= 60; step += 1) {
      const pose = restingArms(handAt(STANDING, [0.34 - step * 0.007, 1.12, 0.12]))
      const { wrist } = armPlaces(pose, 'left')

      if (last) {
        expect(lengthVec(subVec(wrist, last)), `step ${step}`).toBeLessThan(0.03)
      }

      last = wrist
    }
  })

  it('keeps arms out of the body in every motion', () => {
    for (const motion of BODY_MOTIONS) {
      const body = applyMotion({
        body: {
          poseKeys: [{ at: 0, pose: STANDING }],
          faceKeys: [{ at: 0, weights: {} }],
          faceLoop: 'none',
          isBlinking: false,
        },
        motion,
        at: 0,
        clipSeconds: CLIP,
      })

      const object = {
        id: 'person',
        itemId: 'mannequin',
        color: 'grey' as const,
        keys: [
          {
            at: 0,
            position: [0, 0, 0] as Vec3,
            turnDeg: [0, 0, 0] as Vec3,
            scale: [1, 1, 1] as Vec3,
          },
        ],
        isSmooth: false,
        isFacingPath: false,
        loop: 'none' as const,
        body,
      }

      for (let frame = 0; frame <= 60; frame += 1) {
        const { pose } = livingBody({ object, body, moment: clipMoment(frame / 60, CLIP) })

        expect(deepest(pose), `${motion.id} ${frame}`).toBeLessThan(0.008)
      }
    }
  })

  it('leaves an arm that touches nothing as it is', () => {
    const raised = change(STANDING, { limbs: { upperarm_l: [1, 0.4, 0.2], lowerarm_l: [1, 0, 0] } })

    expect(restingArms(raised)).toBe(raised)
    expect(restingArms(STANDING)).toBe(STANDING)
  })
})

/** A pose somebody could bend by hand: arms and legs anywhere in front, also through each other. */
function randomPose(next: () => number): BodyPose {
  const near = (way: Vec3): Vec3 => {
    return [
      way[0] + (next() - 0.5) * 1.6,
      way[1] + (next() - 0.5) * 1.6,
      way[2] + (next() - 0.5) * 1.6,
    ]
  }

  const [left, right] = [near([0, 0, 0.7]), near([0, 0, 0.7])]

  return withinJoints(
    change(STANDING, {
      limbs: {
        ...{ upperarm_l: near([0, -0.4, 0.5]), lowerarm_l: left, hand_l: left },
        ...{ upperarm_r: near([0, -0.4, 0.5]), lowerarm_r: right, hand_r: right },
        ...{ thigh_l: near([0, -0.6, 0.6]), calf_l: near([0, -0.8, -0.3]) },
        ...{ thigh_r: near([0, -0.6, 0.6]), calf_r: near([0, -0.8, -0.3]) },
      },
    }),
  )
}

describe('limbs and each other', () => {
  it('gives every ready pose legs and arms that do not go through each other', () => {
    for (const { id, pose } of POSE_PRESETS) {
      expect(legDepth(pose), id).toBeLessThan(0.002)
      expect(restingBody(pose), id).toBe(pose)
    }
  })

  it('takes apart what somebody bends by hand', () => {
    let seed = 7

    const next = (): number => {
      seed = (seed * 16_807) % 2_147_483_647

      return seed / 2_147_483_647
    }

    let through = 0
    let stuck = 0

    for (let count = 0; count < 600; count += 1) {
      const pose = randomPose(next)
      const free = restingBody(pose)

      through += Number(Math.max(armDepth(pose), legDepth(pose)) > 0.02)
      stuck += Number(armDepth(free) > 0.01)
      expect(legDepth(free), `pose ${String(count)}`).toBeLessThan(0.01)
    }

    expect(through).toBeGreaterThan(150)
    expect(stuck).toBeLessThan(3)
  })

  it('stays clean between any two ready poses', () => {
    for (const [index, from] of POSE_PRESETS.entries()) {
      const to = POSE_PRESETS[(index * 7 + 5) % POSE_PRESETS.length] ?? from

      const body: CharacterBody = {
        poseKeys: [
          { at: 0, pose: from.pose },
          { at: 1, pose: to.pose },
        ],
        faceKeys: [{ at: 0, weights: {} }],
        faceLoop: 'none',
        isBlinking: false,
      }

      for (let step = 0; step <= 20; step += 1) {
        const pose = restingBody(poseAt(body, step / 20))
        const name = `${from.id} to ${to.id}, ${String(step)}`

        expect(armDepth(pose), name).toBeLessThan(0.008)
        expect(legDepth(pose), name).toBeLessThan(0.005)
      }
    }
  })

  it('moves only the limb in the hand of the user', () => {
    const crossed = change(STANDING, {
      limbs: {
        ...{ upperarm_l: [0.1, -0.7, 0.7], lowerarm_l: [-0.9, 0.1, 0.4], hand_l: [-1, 0, 0.2] },
        ...{ upperarm_r: [-0.1, -0.7, 0.7], lowerarm_r: [0.9, 0.1, 0.4], hand_r: [1, 0, 0.2] },
        ...{ thigh_l: [-0.1, -0.7, 0.7], calf_l: [-0.5, -0.8, 0.1] },
        ...{ thigh_r: [0.1, -0.7, 0.7], calf_r: [0.5, -0.8, 0.1] },
      },
    })

    const legs = freeLegs({ pose: crossed, build: undefined, moving: 'right' })
    const arms = restedArms({ pose: crossed, build: undefined, moving: 'right' })

    expect(Math.min(armDepth(crossed), legDepth(crossed))).toBeGreaterThan(0.02)
    expect(legs.limbs.calf_l).toEqual(crossed.limbs.calf_l)
    expect(legDepth(legs)).toBeLessThan(0.005)
    expect(arms.limbs.lowerarm_l).toEqual(crossed.limbs.lowerarm_l)
    expect(armDepth(arms)).toBeLessThan(0.005)
  })
})

describe('a dragged hand', () => {
  it('lays the palm on the body when a hand is dragged onto it, and only there', () => {
    const palmAngle = (pose: BodyPose): number => {
      rig.solve(pose)

      const wrist = rig.place('hand_l').clone()
      const index = rig.place('index_01_l').clone().sub(wrist)
      const little = rig.place('pinky_01_l').clone().sub(wrist)
      const palm = index.cross(little).normalize().negate()
      const [x, y, z] = bodySide({ pose, side: 'left' }).outward

      return MathUtils.radToDeg(palm.angleTo(new Vector3(-x, -y, -z)))
    }

    const across = change(handAt(STANDING, [0.08, 1.05, 0.14]), { limbs: { hand_l: [-1, 0, 0] } })
    const rested = restingArms(across)

    rig.solve(rested)

    const laid = layHand({ rig, pose: rested, side: 'left', startTwist: 0 })

    expect(palmAngle(laid)).toBeLessThan(35)
    expect(palmAngle(laid)).toBeLessThan(palmAngle(rested))

    const away = handAt(STANDING, [0.6, 1.3, 0.1])

    rig.solve(away)
    expect(layHand({ rig, pose: away, side: 'left', startTwist: 0 })).toBe(away)
  })
})
