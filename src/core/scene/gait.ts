import type { BodyPose, PoseLimbs, PoseTurns } from './body-pose'
import type { Vec3 } from './camera-moves'
import { change, FIST } from './pose-builder'

const DEG = Math.PI / 180

/** Angles of one full step cycle, in degrees. */
interface GaitStyle {
  strideMeters: number
  thigh: number
  knee: number
  arm: number
  elbow: number
  lean: number

  /** Drop of the hip on the side of the free leg. */
  hipTilt: number
}

export const WALK: GaitStyle = {
  strideMeters: 1.4,
  thigh: 27,
  knee: 48,
  arm: 22,
  elbow: 14,
  lean: 2,
  hipTilt: -3.5,
}

export const RUN: GaitStyle = {
  strideMeters: 2.6,
  thigh: 46,
  knee: 100,
  arm: 42,
  elbow: 80,
  lean: 12,
  hipTilt: -4.5,
}

/** Faster than this, in meters per second, a person runs. */
export const RUN_SPEED = 2.4

/** Points down, tipped forward by the angle. */
function hanging(forwardDeg: number, side: number): Vec3 {
  const angle = forwardDeg * DEG

  return [side, -Math.cos(angle), Math.sin(angle)]
}

/** Foot direction: flat under the body, heel up behind it, toes up in front. */
function footOf(calfDeg: number): Vec3 {
  const pitch = Math.max(0, calfDeg) * 0.7 + Math.min(0, calfDeg) * 0.9 - 27
  const angle = pitch * DEG

  return [0.05, Math.sin(angle), Math.cos(angle)]
}

/** A limb that hangs or stands is free to step. Raised arms and sitting legs are not. */
function isDown(direction: Vec3): boolean {
  return direction[1] < -0.8 * Math.hypot(...direction)
}

interface GaitParams {
  base: BodyPose
  style: GaitStyle

  /** Turns of the step cycle, 1 is a left and a right step. */
  cycle: number

  /** 0 stands, 1 takes full steps. */
  strength: number
}

interface ArmSwingParams {
  limbs: PoseLimbs
  side: 'l' | 'r'
  swing: number
  style: GaitStyle
}

/** Swings an arm that hangs. A raised arm keeps its pose. */
function armSwing(params: ArmSwingParams): Partial<PoseLimbs> {
  const { limbs, side, swing, style } = params

  if (!isDown(limbs[`upperarm_${side}`])) {
    return {}
  }

  const sign = side === 'l' ? 1 : -1
  const lower = hanging(swing * style.arm + style.elbow, 0.05 * sign)

  return {
    [`upperarm_${side}`]: hanging(swing * style.arm, 0.17 * sign),
    [`lowerarm_${side}`]: lower,
    [`hand_${side}`]: lower,
  }
}

interface LegStepParams {
  side: 'l' | 'r'
  thigh: number
  knee: number
}

function legStep(params: LegStepParams): Partial<PoseLimbs> {
  const { side, thigh, knee } = params
  const sign = side === 'l' ? 1 : -1

  return {
    [`thigh_${side}`]: hanging(thigh, 0.03 * sign),
    [`calf_${side}`]: hanging(thigh - knee, 0.02 * sign),
    [`foot_${side}`]: footOf(thigh - knee),
  }
}

interface TrunkSwing {
  swing: number

  /** 1 while the left leg swings forward, -1 while the right one does. */
  lift: number
}

/** The hip drops on the side of the free leg, the body turns against the legs and leans into the run. */
function trunkSwing(params: GaitParams, step: TrunkSwing): PoseTurns {
  const { base, style, strength } = params
  const { swing, lift } = step
  const [hipBend, , hipLean] = base.turns.pelvis ?? [0, 0, 0]
  const [bend, , lean] = base.turns.spine_01 ?? [0, 0, 0]
  const [neckBend, neckTurn, neckLean] = base.turns.neck_01 ?? [0, 0, 0]
  const tilt = lift * style.hipTilt

  return {
    pelvis: [hipBend, swing * 6, hipLean + tilt],
    spine_01: [bend + style.lean * strength, -swing * 12, lean - tilt * 1.5],

    // The eyes keep looking ahead while the chest turns below them.
    neck_01: [neckBend, neckTurn + swing * 6, neckLean + tilt * 0.5],
  }
}

/** Steps on top of a pose. Raised arms keep their pose, sitting legs do not step. */
export function gaitPose(params: GaitParams): BodyPose {
  const { base, style, cycle, strength } = params
  const { limbs } = base

  if (strength === 0 || !isDown(limbs.thigh_l) || !isDown(limbs.thigh_r)) {
    return base
  }

  const turn = cycle * Math.PI * 2
  const swing = Math.sin(turn) * strength
  const knee = Math.cos(turn) * style.knee * strength
  const thigh = swing * style.thigh

  const stepped = change(base, {
    limbs: {
      ...legStep({ side: 'l', thigh, knee: Math.max(0, knee) }),
      ...legStep({ side: 'r', thigh: -thigh, knee: Math.max(0, -knee) }),
      ...armSwing({ limbs, side: 'l', swing: -swing, style }),
      ...armSwing({ limbs, side: 'r', swing, style }),
    },
    turns: trunkSwing(params, { swing, lift: Math.cos(turn) * strength }),
  })

  if (style.elbow > 45) {
    return change(stepped, { left: FIST, right: FIST })
  }

  return stepped
}
