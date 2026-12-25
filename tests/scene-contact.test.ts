import fs from 'node:fs'
import path from 'node:path'

import { MathUtils, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import { livingBody } from '../src/core/scene/body-at'
import { armDepth, bodySide, restingArms } from '../src/core/scene/body-contact'
import { BODY_MOTIONS } from '../src/core/scene/body-motions'
import { armPlaces } from '../src/core/scene/body-places'
import type { BodyPose } from '../src/core/scene/body-pose'
import type { Vec3 } from '../src/core/scene/camera-moves'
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
