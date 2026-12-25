import fs from 'node:fs'
import path from 'node:path'

import { type Object3D, Quaternion, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { beforeAll, describe, expect, it } from 'vitest'

import { POSE_LIMBS } from '../src/core/scene/body-pose'
import { floorRaise } from '../src/core/scene/body-reach'
import { STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS, posePreset } from '../src/core/scene/pose-presets'
import { dragJoint, rotateJoint } from '../src/features/scene/joint-edits'
import { LIMB_ENDS, Rig } from '../src/features/scene/rig'

let root: Object3D
let rig: Rig

beforeAll(async () => {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))
  const bytes = file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
  const { scene } = await new GLTFLoader().parseAsync(bytes, '')

  root = scene
  rig = new Rig(scene)
})

describe('character rig', () => {
  it('points every limb where the pose says, in every ready pose', () => {
    for (const { id, pose } of POSE_PRESETS) {
      rig.solve(pose)

      for (const limb of POSE_LIMBS) {
        const along = rig.place(LIMB_ENDS[limb]).clone().sub(rig.place(limb)).normalize()
        const wanted = new Vector3(...pose.limbs[limb]).normalize()

        expect(along.distanceTo(wanted), `${id} ${limb}`).toBeLessThan(0.01)
      }
    }
  })

  it('computes the same joint places three.js draws', () => {
    rig.solve(posePreset('hero').pose)
    root.updateMatrixWorld(true)

    for (const bone of ['head', 'hand_l', 'foot_r', 'index_03_r']) {
      const drawn = root.getObjectByName(bone)?.getWorldPosition(new Vector3())

      expect(drawn?.distanceTo(rig.place(bone)), bone).toBeLessThan(0.001)
    }
  })

  it('stands on the floor at rest and lowers the hips to sit', () => {
    rig.solve(STANDING)
    expect(Math.abs(floorRaise(STANDING))).toBeLessThan(0.03)

    rig.solve(posePreset('sit').pose)

    const hips = rig.place('pelvis').y + floorRaise(posePreset('sit').pose)

    expect(hips).toBeGreaterThan(0.35)
    expect(hips).toBeLessThan(0.6)
  })

  it('closes the fingers into the palm on both hands', () => {
    for (const [side, hand] of [
      ['l', 'left'],
      ['r', 'right'],
    ] as const) {
      const reach = (): number => {
        return rig.place(`middle_03_${side}`).distanceTo(rig.place(`hand_${side}`))
      }

      rig.solve(STANDING)

      const open = reach()

      rig.solve({ ...STANDING, hands: { ...STANDING.hands, [hand]: [1, 1, 1, 1, 1] } })
      expect(reach()).toBeLessThan(open * 0.8)
    }
  })
})

describe('joint edits', () => {
  it('puts a dragged wrist at the pointer', () => {
    rig.solve(STANDING)

    const target = rig
      .place('upperarm_l')
      .clone()
      .add(new Vector3(0.1, 0.15, 0.3))

    const pose = dragJoint({ pose: STANDING, bone: 'hand_l', target, rig })

    rig.solve(pose)
    expect(rig.place('hand_l').distanceTo(target)).toBeLessThan(0.001)
  })

  it('turns the chest and takes the arms along', () => {
    rig.solve(STANDING)

    const delta = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2)
    const pose = rotateJoint({ pose: STANDING, joint: 'spine_03', delta, rig })

    expect(pose.turns.spine_03?.[1]).toBeCloseTo(90)
    expect(pose.limbs.upperarm_l[2]).toBeCloseTo(-STANDING.limbs.upperarm_l[0])
    expect(pose.limbs.thigh_l).toEqual(STANDING.limbs.thigh_l)
  })

  it('keeps a pure twist as a twist', () => {
    rig.solve(STANDING)

    const axis = new Vector3(...STANDING.limbs.lowerarm_r).normalize()
    const delta = new Quaternion().setFromAxisAngle(axis, Math.PI / 6)
    const pose = rotateJoint({ pose: STANDING, joint: 'lowerarm_r', delta, rig })
    const before = new Vector3(...STANDING.limbs.lowerarm_r).normalize()

    expect(pose.twists.lowerarm_r).toBeCloseTo(30)
    expect(before.distanceTo(new Vector3(...pose.limbs.lowerarm_r))).toBeLessThan(0.001)
  })
})
