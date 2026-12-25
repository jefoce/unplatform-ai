import { clamp } from 'lodash-es'

import { type BodyPose, poseFromNumbers, type PoseLimbs, poseNumbers } from './body-pose'
import { floorRaise } from './body-reach'
import type { Vec3 } from './camera-moves'
import { airShare, type Flight } from './flight'
import { curveAt } from './key-track'
import { CROUCH } from './motion-poses'
import { arm, arms, back, change, leg, legs, STANDING, TOES_BACK, TOES_DOWN } from './pose-builder'

/** Whole body stretched, the last toes on the ground, arms on their way up. */
const PUSH_OFF = change(STANDING, {
  limbs: {
    ...legs([0.05, -0.98, 0.06], [0.03, -0.98, -0.14], TOES_DOWN),
    ...arms([0.3, 0.2, 1], [0.12, 0.65, 0.75]),
  },
  turns: { pelvis: [6, 0, 0], ...back([-4, 0, 0], [-6, 0, 0]) },
})

const TUCK = change(STANDING, {
  limbs: {
    ...leg('l', [[0.12, -0.62, 0.78], [0.03, -0.86, -0.5], TOES_DOWN]),
    ...leg('r', [[0.1, -0.76, 0.6], [0.03, -0.78, -0.62], TOES_DOWN]),
    ...arms([0.7, 0.35, 0.6], [0.3, 0.7, 0.6]),
  },
  turns: { pelvis: [8, 0, 0], ...back([10, 0, 0], [-10, 0, 0]) },
})

/** Legs look for the floor before they touch it. */
const REACH = change(STANDING, {
  limbs: {
    ...legs([0.12, -0.94, 0.3], [0.05, -0.98, -0.08], [0.06, -0.7, 0.7]),
    ...arms([0.75, -0.1, 0.55], [0.4, 0.05, 0.9]),
  },
  turns: { pelvis: [8, 0, 0], ...back([8, 0, 0], [6, 0, 0]) },
})

const LAND = change(CROUCH, {
  limbs: arms([0.5, -0.65, 0.6], [0.25, -0.35, 0.9]),
})

const LEAP_OFF = change(STANDING, {
  limbs: {
    ...leg('l', [
      [0.06, -0.55, 0.85],
      [0.03, -0.92, -0.35],
    ]),
    ...leg('r', [[0.06, -0.94, -0.32], [0.03, -0.9, -0.42], TOES_DOWN]),
    ...arm('l', [
      [0.25, -0.75, -0.6],
      [0.1, -0.7, 0.6],
    ]),
    ...arm('r', [
      [0.25, -0.35, 0.9],
      [0, 0.6, 0.8],
    ]),
  },
  turns: { pelvis: [8, 0, 0] },
})

const LEAP = change(STANDING, {
  limbs: {
    ...leg('l', [
      [0.06, -0.3, 0.95],
      [0.03, -0.75, 0.6],
    ]),
    ...leg('r', [[0.06, -0.55, -0.85], [0.03, -0.3, -0.95], TOES_BACK]),
    ...arm('l', [
      [0.7, -0.15, -0.6],
      [0.5, 0.1, 0.4],
    ]),
    ...arm('r', [
      [0.45, 0.1, 0.9],
      [0.1, 0.5, 0.85],
    ]),
  },
  turns: { pelvis: [6, 0, 0], ...back([6, 0, 0], [-4, 0, 0]) },
})

const LEAP_REACH = change(STANDING, {
  limbs: {
    ...leg('l', [
      [0.06, -0.9, 0.42],
      [0.03, -0.98, 0.1],
    ]),
    ...leg('r', [[0.06, -0.9, -0.3], [0.03, -0.45, -0.88], TOES_BACK]),
    ...arms([0.5, -0.6, 0.2], [0.25, -0.35, 0.8]),
  },
  turns: { pelvis: [8, 0, 0], ...back([4, 0, 0]) },
})

type PoseStep = [seconds: number, pose: BodyPose]

function stepsOf(flight: Flight, base: BodyPose): PoseStep[] {
  const { start, end, total, isRunIn, isRunOut } = flight
  const bend = isRunIn ? 0.14 : 0.42
  const ready = Math.min(start, bend)
  const settle = total - end
  const middle = (start + end) / 2
  const near = Math.min(0.05, (end - start) / 4)
  const off = isRunIn ? LEAP_OFF : PUSH_OFF
  const high = isRunIn ? LEAP : TUCK
  const reach = isRunOut ? LEAP_REACH : REACH
  const steps: PoseStep[] = [[start - ready, base]]

  if (!isRunIn) {
    steps.push([start - ready * 0.28, CROUCH])
  }

  steps.push([start + near / 2, off], [middle, high], [end - near, reach])

  if (!isRunOut) {
    steps.push([end + settle * 0.3, LAND])
  }

  return [...steps, [total, base]]
}

function isHanging(upperArm: Vec3): boolean {
  return upperArm[1] < -0.8 * Math.hypot(...upperArm)
}

/** Arms that hold or show something keep doing it in the air. */
function keptArms(base: BodyPose): Partial<PoseLimbs> {
  const kept: Partial<PoseLimbs> = {}

  for (const side of ['l', 'r'] as const) {
    if (!isHanging(base.limbs[`upperarm_${side}`])) {
      kept[`upperarm_${side}`] = base.limbs[`upperarm_${side}`]
      kept[`lowerarm_${side}`] = base.limbs[`lowerarm_${side}`]
      kept[`hand_${side}`] = base.limbs[`hand_${side}`]
    }
  }

  return kept
}

const STANDING_HIPS = floorRaise(STANDING)

/** How much of the flight is over the ground: 0 at both ends, 1 in between. */
export function airborne(flight: Flight): number {
  const share = airShare(flight)

  return Math.min(1, 6 * share * (1 - share))
}

/** Bends down, pushes off, pulls the legs up, reaches for the floor and gives in the knees. */
export function jumpPose(base: BodyPose, flight: Flight): BodyPose {
  const { seconds } = flight
  const steps = stepsOf(flight, base)

  if (seconds <= (steps[0]?.[0] ?? 0)) {
    return base
  }

  const moving = poseFromNumbers(
    curveAt({
      at: seconds,
      keys: steps.map(([at, pose]) => {
        return [at, poseNumbers(pose)]
      }),
    }),
  )

  const pose = change(moving, {
    limbs: keptArms(base),
    left: base.hands.left,
    right: base.hands.right,
  })

  // The arc belongs to the hips. Legs that are pulled up leave the ground further below them.
  const pulled = Math.max(0, STANDING_HIPS - floorRaise(pose))

  return { ...pose, lift: clamp(moving.lift + pulled * airborne(flight), 0, 5) }
}
