import type { BodyPose, Fingers, PoseLimbs, PoseTurns, PoseTwists } from './body-pose'
import type { Vec3 } from './camera-moves'
import type { PosePreset } from './scene-preset'
import { mirrorVec } from './vector'

type Side = 'l' | 'r'

/** Upper half, lower half, then the hand or foot. X points away from the body on both sides. */
type LimbLine = [upper: Vec3, lower: Vec3, end?: Vec3]

/** Foot flat on the floor. */
const FLAT_FOOT: Vec3 = [0.06, -0.46, 0.88]

export const TOES_DOWN: Vec3 = [0, -0.85, 0.5]
export const TOES_BACK: Vec3 = [0, -0.15, -1]
export const TOES_UP: Vec3 = [0.1, 0.9, 0.4]

export const RELAXED: Fingers = [0, 0, 0, 0, 0]
export const FIST: Fingers = [0.9, 1, 1, 1, 1]
export const FLAT_HAND: Fingers = [-0.2, -0.25, -0.25, -0.25, -0.25]
export const POINTING: Fingers = [0.8, -0.2, 1, 1, 1]
export const THUMB_UP: Fingers = [-0.4, 1, 1, 1, 1]
export const PEACE: Fingers = [0.9, -0.25, -0.25, 1, 1]
export const GRIP: Fingers = [0.4, 0.6, 0.6, 0.6, 0.6]

function sided(vector: Vec3, side: Side): Vec3 {
  if (side === 'l') {
    return vector
  }

  return mirrorVec(vector)
}

export function arm(side: Side, line: LimbLine): Partial<PoseLimbs> {
  const [upper, lower, hand = lower] = line

  return {
    [`upperarm_${side}`]: sided(upper, side),
    [`lowerarm_${side}`]: sided(lower, side),
    [`hand_${side}`]: sided(hand, side),
  }
}

export function leg(side: Side, line: LimbLine): Partial<PoseLimbs> {
  const [upper, lower, foot = FLAT_FOOT] = line

  return {
    [`thigh_${side}`]: sided(upper, side),
    [`calf_${side}`]: sided(lower, side),
    [`foot_${side}`]: sided(foot, side),
  }
}

export function arms(...line: LimbLine): Partial<PoseLimbs> {
  return { ...arm('l', line), ...arm('r', line) }
}

export function legs(...line: LimbLine): Partial<PoseLimbs> {
  return { ...leg('l', line), ...leg('r', line) }
}

/** Spreads a bend over the whole back, so it curves instead of folding. */
export function back(bend: Vec3, head: Vec3 = [0, 0, 0]): PoseTurns {
  const third: Vec3 = [bend[0] / 3, bend[1] / 3, bend[2] / 3]
  const half: Vec3 = [head[0] / 2, head[1] / 2, head[2] / 2]

  return { spine_01: third, spine_02: third, spine_03: third, neck_01: half, head: half }
}

export const STANDING: BodyPose = {
  limbs: {
    ...arms([0.18, -1, 0], [0.06, -1, 0.15]),
    ...legs([0.05, -1, 0.04], [0.04, -1, -0.03]),
  } as PoseLimbs,
  twists: {},
  turns: {},
  hands: { left: RELAXED, right: RELAXED },
  lift: 0,
}

export interface PoseChange {
  limbs?: Partial<PoseLimbs>
  turns?: PoseTurns
  twists?: PoseTwists
  left?: Fingers
  right?: Fingers
  lift?: number
}

/** Changes some parts of a pose and keeps the rest. */
export function change(base: BodyPose, parts: PoseChange): BodyPose {
  return {
    limbs: { ...base.limbs, ...parts.limbs },
    twists: { ...base.twists, ...parts.twists },
    turns: { ...base.turns, ...parts.turns },
    hands: { left: parts.left ?? base.hands.left, right: parts.right ?? base.hands.right },
    lift: parts.lift ?? base.lift,
  }
}

type Name = [id: string, title: string]

/** A named pose, written as changes to plain standing. */
export function pose([id, title]: Name, parts: PoseChange): PosePreset {
  return { type: 'pose', id, title, pose: change(STANDING, parts) }
}
