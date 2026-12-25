import type { BodyPose, Fingers, HandSide } from './body-pose'
import type { Vec3 } from './camera-moves'
import { type HandReach, reach } from './hand-reach'
import {
  arm,
  arms,
  back,
  change,
  FIST,
  FLAT_HAND,
  GRIP,
  leg,
  legs,
  type PoseChange,
  STANDING,
} from './pose-builder'
import { posePreset } from './pose-presets'

const LEFT_UP = ['l', 'r'] as const
const RIGHT_UP = ['r', 'l'] as const

function stand(parts: PoseChange): BodyPose {
  return change(STANDING, parts)
}

export function named(id: string): BodyPose {
  return posePreset(id).pose
}

export function wavePose(tilt: number): BodyPose {
  return change(named('wave'), {
    limbs: arm('r', [
      [1, 0.05, 0.15],
      [0.2 + tilt, 1, 0.15],
    ]),
  })
}

export const CROUCH = stand({
  limbs: {
    ...legs([0.16, -0.65, 0.8], [0.06, -0.85, -0.55]),
    ...arms([0.2, -0.8, -0.65], [0.1, -1, -0.1]),
  },
  turns: { pelvis: [26, 0, 0], ...back([14, 0, 0], [-22, 0, 0]) },
})

export const REACH_DOWN = stand({
  limbs: {
    ...legs([0.25, -0.12, 1], [0.05, -0.88, -0.5]),
    ...arms([0.08, -0.85, 0.6], [0, -0.95, 0.35]),
  },
  turns: { pelvis: [38, 0, 0], ...back([26, 0, 0], [-8, 0, 0]) },
  left: GRIP,
  right: GRIP,
})

export const BUCKLE = stand({
  limbs: {
    ...legs([0.12, -0.7, 0.7], [0.05, -0.35, -0.95], [0, -0.7, -0.6]),
    ...arms([0.6, -0.6, 0.5], [0.3, -0.5, 0.8]),
  },
  turns: { pelvis: [30, 0, 0], ...back([24, 0, 10], [10, 0, 0]) },
})

export function clap(gap: number): BodyPose {
  return stand({
    limbs: arms([0.35 + gap * 0.4, -0.9, 0.45], [-0.55 + gap, 0.25, 0.85], [-0.2 + gap, 0.6, 0.8]),
    left: FLAT_HAND,
    right: FLAT_HAND,
  })
}

export function gesture(left: Vec3, right: Vec3): BodyPose {
  return stand({
    limbs: {
      ...arm('l', [[0.28, -1, 0.22], left]),
      ...arm('r', [[0.28, -1, 0.22], right]),
    },
    left: [0, -0.1, -0.1, 0.1, 0.2],
    right: [0, -0.1, -0.1, 0.1, 0.2],
  })
}

export function headTurn(turn: Vec3): BodyPose {
  const half: Vec3 = [turn[0] / 2, turn[1] / 2, turn[2] / 2]

  return stand({ turns: { neck_01: half, head: half } })
}

export function groove(side: number): BodyPose {
  return stand({
    limbs: {
      ...arm('l', [
        [0.7, -0.35 + side * 0.5, 0.4],
        [-0.1, 0.8, 0.6],
      ]),
      ...arm('r', [
        [0.7, -0.35 - side * 0.5, 0.4],
        [-0.1, 0.8, 0.6],
      ]),
      ...leg('l', [
        [0.2, -0.95, 0.18 + Math.max(0, side) * 0.35],
        [0.05, -0.98, -0.2 - Math.max(0, side) * 0.35],
      ]),
      ...leg('r', [
        [0.2, -0.95, 0.18 + Math.max(0, -side) * 0.35],
        [0.05, -0.98, -0.2 - Math.max(0, -side) * 0.35],
      ]),
    },
    turns: {
      pelvis: [0, side * 14, side * 7],
      ...back([4, -side * 20, -side * 10], [6, 0, side * 8]),
    },
    left: FIST,
    right: FIST,
  })
}

const LOOSE_FIST: Fingers = [0.5, 0.55, 0.7, 0.8, 0.85]
const SOFT_HAND: Fingers = [0.05, 0.05, 0.12, 0.2, 0.28]

/** A flat hand along the side of the head, fingers up. */
function handOnHead(side: HandSide): HandReach {
  return {
    side,
    tip: [0.092, 1.695, 0.03],
    point: [-0.06, 1, -0.16],
    fingers: SOFT_HAND,
    twist: -85,
  }
}

/** Palms at the sides of the head, elbows wide, swaying from side to side. */
export function headHold(side: number): BodyPose {
  const swayed = stand({
    turns: {
      pelvis: [0, side * 4, side * 4],
      ...back([5, side * 8, -side * 9], [15, side * 8, side * 15]),
      clavicle_l: [0, 0, 8],
      clavicle_r: [0, 0, -8],
    },
  })

  return reach(reach(swayed, handOnHead('left')), handOnHead('right'))
}

/** One fist up at the chest, the other low in front, the shoulders going with them. */
export function crossedFists(side: 1 | -1): BodyPose {
  const isLeftUp = side === 1
  const [up, low] = isLeftUp ? LEFT_UP : RIGHT_UP

  return stand({
    limbs: {
      ...arm(up, [
        [0.3, -0.72, 0.62],
        [-0.62, 0.66, 0.34],
        [-0.35, 0.8, 0.3],
      ]),
      ...arm(low, [
        [0.42, -0.86, 0.16],
        [-0.5, 0.12, 0.86],
        [-0.72, -0.05, 0.6],
      ]),
      ...legs([0.12, -0.97, 0.2], [0.05, -0.97, -0.22]),
    },
    turns: {
      pelvis: [2, side * 8, -side * 5],
      ...back([5, side * 16, side * 7], [2, -side * 14, side * 9]),
      [`clavicle_${up}`]: [0, 0, side * 9],
    },
    left: LOOSE_FIST,
    right: LOOSE_FIST,
  })
}

/** One hand on the hip, the other comes to the chest, weight on one leg. */
export function handToHeart(share: number): BodyPose {
  return stand({
    limbs: {
      ...arm('r', [
        [0.78, -0.75, -0.3],
        [-0.62, -0.62, 0.48],
        [-0.55, -0.7, 0.35],
      ]),
      ...arm('l', [
        [0.5, -0.8, 0.3 + share * 0.25],
        [-0.8 * share, 0.5 * share - 0.7 * (1 - share), 0.42],
        [-0.95 * share, 0.3 * share - 0.6 * (1 - share), -0.02],
      ]),
      ...leg('l', [
        [0.16, -0.97, 0.16],
        [0.05, -0.97, -0.2],
      ]),
    },
    turns: {
      pelvis: [0, -6, 6],
      ...back([-2, 10 * share, -9], [2, -8 * share, 5 + 4 * share]),
    },
    left: SOFT_HAND,
    right: SOFT_HAND,
  })
}

export function breath(share: number): BodyPose {
  return stand({
    limbs: arms([0.18 + share * 0.03, -1, 0], [0.06, -1, 0.15 + share * 0.03]),
    turns: {
      pelvis: [0, 0, -1.5 + share * 3],
      spine_03: [-share * 2.5, 0, 0],
      clavicle_l: [0, 0, share * 2],
      clavicle_r: [0, 0, -share * 2],
      head: [share * 2, 0, 1.5 - share * 3],
    },
  })
}
