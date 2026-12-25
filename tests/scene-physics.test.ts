import { describe, expect, it } from 'vitest'

import { livingBody, movedBy } from '../src/core/scene/body-at'
import { BODY_MOTIONS } from '../src/core/scene/body-motions'
import { massCenter } from '../src/core/scene/body-places'
import type { BodyPose } from '../src/core/scene/body-pose'
import type { Vec3 } from '../src/core/scene/camera-moves'
import { type CharacterBody, poseAt } from '../src/core/scene/character-body'
import { faceAt } from '../src/core/scene/face-motion'
import { feetOf, footLifts, grounded, shiftHips } from '../src/core/scene/footing'
import { withinJoints } from '../src/core/scene/joint-limits'
import { flowingPose, personSeed } from '../src/core/scene/living-pose'
import { applyMotion } from '../src/core/scene/motion-keys'
import { clipMoment } from '../src/core/scene/object-motion'
import { change, STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS, posePreset } from '../src/core/scene/pose-presets'
import type { SceneObject } from '../src/core/scene/scene-object'
import { lengthVec, subVec } from '../src/core/scene/vector'

const CLIP = 5
const FRAMES = CLIP * 24
const SKIPPED = ['walk', 'run']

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

function personOf(body: CharacterBody, id = 'person'): SceneObject {
  return {
    id,
    itemId: 'mannequin',
    color: 'grey',
    keys: [{ at: 0, position: [0, 0, 0], turnDeg: [0, 0, 0], scale: [1, 1, 1] }],
    isSmooth: false,
    isFacingPath: false,
    loop: 'none',
    body,
  }
}

function acted(id: string): CharacterBody {
  const motion = BODY_MOTIONS.find((candidate) => {
    return candidate.id === id
  })

  if (!motion) {
    throw new Error(`No motion ${id}`)
  }

  return applyMotion({ body: bodyOf(STANDING), motion, at: 0, clipSeconds: CLIP })
}

function flat([x, , z]: Vec3): number {
  return Math.hypot(x, z)
}

/** 1 when a foot carries at least its half before and after a step in time. */
function carried(now: number, before: number): number {
  return Number(Math.min(now, before) > 0.42)
}

interface Skate {
  held: number
  pinned: number
}

/** Meters the foot that carries the body slides, with the physics and with fixed hips. */
function skating(body: CharacterBody): Skate {
  const object = personOf(body)
  let held = 0
  let pinned = 0
  let before: Record<'held' | 'pinned', ReturnType<typeof feetOf>> | null = null
  let last: Vec3 = [0, 0, 0]

  for (let frame = 0; frame <= FRAMES; frame += 1) {
    const moment = clipMoment(frame / FRAMES, CLIP)
    const { pose, offset } = livingBody({ object, body, moment })
    const now = { held: feetOf(pose), pinned: feetOf(poseAt(body, moment.at)) }

    if (before) {
      for (const side of ['left', 'right'] as const) {
        // A foot in the air is free to go anywhere.
        const weight = carried(now.held[side].weight, before.held[side].weight)
        const moved = subVec(now.held[side].place, before.held[side].place)

        held += weight * flat([moved[0] + offset[0] - last[0], 0, moved[2] + offset[2] - last[2]])

        const bare = carried(now.pinned[side].weight, before.pinned[side].weight)

        pinned += bare * flat(subVec(now.pinned[side].place, before.pinned[side].place))
      }
    }

    before = now
    last = offset
  }

  return { held, pinned }
}

describe('planted feet', () => {
  it.each(['bow', 'kick', 'sit-down', 'pick-up', 'jump', 'to-heart'])(
    'lets the body move over the feet in "%s"',
    (id) => {
      const { held, pinned } = skating(acted(id))

      expect(held).toBeLessThan(Math.max(0.05, pinned * 0.6))
    },
  )

  it('never moves someone who walks on the spot, or a body that is switched off', () => {
    const moment = clipMoment(0.4, CLIP)

    for (const body of [acted('walk'), { ...acted('bow'), isAlive: false }]) {
      expect(livingBody({ object: personOf(body), body, moment }).offset).toEqual([0, 0, 0])
    }
  })

  it('keeps every foot where it is when the hips shift', () => {
    const moved = feetOf(shiftHips(STANDING, [0.04, 0, -0.03]))
    const still = feetOf(STANDING)

    for (const side of ['left', 'right'] as const) {
      const [x, , z] = subVec(moved[side].place, still[side].place)

      expect(x).toBeCloseTo(-0.04, 2)
      expect(z).toBeCloseTo(0.03, 2)
    }
  })
})

function overFeet(pose: BodyPose): number {
  const feet = feetOf(pose)
  const { left, right } = feet
  const [x, , z] = massCenter(pose)

  return Math.hypot(
    x - left.place[0] * left.weight - right.place[0] * right.weight,
    z - left.place[2] * left.weight - right.place[2] * right.weight,
  )
}

describe('balance', () => {
  it.each(['bow', 'kick'])('brings the weight closer to the feet in "%s"', (id) => {
    const { pose } = posePreset(id)

    const settled = grounded({
      pose,
      base: STANDING,
      sway: [0, 0, 0],
      lifts: footLifts(pose),
      strength: 1,
    })

    expect(overFeet(settled.pose)).toBeLessThan(overFeet(pose) * 0.75)
  })

  it('leaves someone who sits or lies alone', () => {
    for (const id of ['sit', 'lie-back', 'sit-floor']) {
      const { pose } = posePreset(id)

      const lifts = footLifts(pose)
      const settled = grounded({ pose, base: pose, sway: [0.02, 0, 0], lifts, strength: 1 })

      expect(settled.pose, id).toEqual(pose)
    }
  })
})

describe('weight of the arms', () => {
  const raised = change(STANDING, {
    limbs: { upperarm_l: [1, 0, 0], lowerarm_l: [1, 0, 0], hand_l: [1, 0, 0] },
  })

  const body: CharacterBody = {
    ...bodyOf(STANDING),
    poseKeys: [
      { at: 0, pose: STANDING },
      { at: 0.2, pose: STANDING },
      { at: 0.3, pose: raised },
      { at: 1, pose: raised },
    ],
  }

  function heightAt(limb: 'upperarm_l' | 'lowerarm_l' | 'hand_l', seconds: number): number {
    const moment = { seconds, at: seconds / CLIP, clipSeconds: CLIP }

    return flowingPose(body, moment).limbs[limb][1]
  }

  it('moves the hand after the elbow, a little too far, and then rests', () => {
    expect(heightAt('upperarm_l', 1.3)).toBeGreaterThan(heightAt('hand_l', 1.3))

    const swing = Array.from({ length: 30 }, (_value, step) => {
      return heightAt('hand_l', 1.4 + step * 0.03)
    })

    const highest = Math.max(...swing)

    expect(highest).toBeGreaterThan(0.02)
    expect(highest).toBeLessThan(0.25)
    expect(heightAt('hand_l', 3.5)).toBeCloseTo(0, 3)
  })

  it('gives the same frame in any order', () => {
    const later = heightAt('hand_l', 1.6)

    heightAt('hand_l', 4)
    expect(heightAt('hand_l', 1.6)).toBe(later)
  })
})

describe('joint limits', () => {
  it('leaves every ready pose as it is', () => {
    for (const { id, pose } of POSE_PRESETS) {
      expect(withinJoints(pose), id).toEqual(pose)
    }
  })

  it('stops a neck, a wrist and an elbow where a person would', () => {
    const broken = change(STANDING, {
      turns: { head: [0, 170, 0], neck_01: [0, 30, 0] },
      limbs: { upperarm_l: [0, -1, 0], lowerarm_l: [0.01, 1, 0], hand_l: [0, -1, 0.01] },
    })

    const { turns, limbs } = withinJoints(broken)

    expect((turns.head?.[1] ?? 0) + (turns.neck_01?.[1] ?? 0)).toBeCloseTo(88)
    expect(lengthVec(subVec(limbs.lowerarm_l, [0, 1, 0]))).toBeGreaterThan(0.3)
    expect(limbs.hand_l[1]).toBeGreaterThan(-0.9)
  })
})

describe('a living body', () => {
  it('breathes in its own time and stays inside its limits in every motion', () => {
    expect(personSeed('a')).not.toBe(personSeed('b'))

    for (const { id } of BODY_MOTIONS) {
      const body = acted(id)

      for (let frame = 0; frame <= FRAMES; frame += 6) {
        const moment = clipMoment(frame / FRAMES, CLIP)
        const { pose } = livingBody({ object: personOf(body), body, moment })

        for (const [limb, direction] of Object.entries(pose.limbs)) {
          expect(lengthVec(direction), `${id} ${limb}`).toBeGreaterThan(0.3)
        }

        if (!SKIPPED.includes(id)) {
          expect(pose.lift, id).toBeGreaterThanOrEqual(0)
        }
      }
    }
  })

  it('looks where the head is going before the head gets there', () => {
    const turned = change(STANDING, { turns: { head: [0, 50, 0] } })

    const body: CharacterBody = {
      ...bodyOf(STANDING),
      poseKeys: [
        { at: 0, pose: STANDING },
        { at: 0.3, pose: STANDING },
        { at: 0.4, pose: turned },
        { at: 1, pose: turned },
      ],
    }

    const eyes = (at: number): number => {
      return faceAt(body, clipMoment(at, CLIP)).eyeLookOutLeft ?? 0
    }

    expect(eyes(0.1)).toBe(0)
    expect(eyes(0.33)).toBeGreaterThan(0.1)
    expect(eyes(0.7)).toBe(0)
  })

  it('moves an offset with the way the person faces', () => {
    const turned = movedBy(
      { position: [1, 0, 1], turnDeg: [0, 90, 0], scale: [2, 2, 2] },
      [0, 0, 0.1],
    )

    expect(turned.position[0]).toBeCloseTo(1.2)
    expect(turned.position[2]).toBeCloseTo(1)
  })

  it('is quick enough for a crowd', () => {
    const body = acted('dance')
    const object = personOf(body)
    const start = performance.now()

    for (let frame = 0; frame < 240; frame += 1) {
      livingBody({ object, body, moment: clipMoment(frame / 240, CLIP) })
    }

    const each = (performance.now() - start) / 240

    expect(each).toBeLessThan(5)
  })
})
