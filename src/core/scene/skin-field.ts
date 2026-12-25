import type { Vec3 } from './camera-moves'
import {
  FACE_GRIPS,
  type FaceGrip,
  PULL_AXES,
  PULL_METERS,
  PULL_PLACES,
  type PullPlace,
} from './face-warps'
import type { FaceWeights } from './scene-preset'
import { lengthVec, scaleVec, subVec } from './vector'

/**
 * All places are on the resting mannequin head, in meters: +X its left, +Y up,
 * +Z its front.
 */
export interface SkinLump {
  center: Vec3
  radius: number

  /** 0 keeps the size, 1 doubles it. The skin around makes room. */
  grow: number

  /** Where the whole lump goes. */
  move: Vec3
}

export interface SkinPull {
  from: Vec3
  by: Vec3

  /** Meters of skin around the point that come along. */
  base: number
}

/** Eyes that pop out, each 0 to 1, and ears that grow. */
interface SkinPair {
  left: number
  right: number
}

/** Radians an eyeball is turned: to the left of the person, and up. */
type EyeAngle = [side: number, height: number]

interface EyeTurns {
  left: EyeAngle
  right: EyeAngle
}

/** A finger or a palm as a ball. */
export interface SkinTouch {
  center: Vec3
  radius: number
}

/** How far soft tissue lags behind the bones. */
export interface SkinLag {
  turn: Vec3

  /** Meters down, from a jaw that dropped. `turn` is in radians. */
  drop: number

  /** 0 is firm skin, 1 is jelly. */
  softness: number
}

/** Everything that deforms one head at one moment. */
export interface SkinField {
  wide: number
  tall: number
  cone: number
  alien: number

  /** Radians around the middle of the face. */
  swirl: number
  lumps: SkinLump[]

  /** How far the lids slide back around a popped eye. */
  lids: SkinPair
  ears: SkinPair
  eyes: EyeTurns
  pulls: SkinPull[]
  touches: SkinTouch[]
  lag: SkinLag

  /** 0 to 1: how much of a cartoon this head is now. The top of it swings more. */
  rubber: number
}

export const NO_LAG: SkinLag = { turn: [0, 0, 0], drop: 0, softness: 0 }

export const MAX_LUMPS = 8
export const MAX_PULLS = 8
export const MAX_TOUCHES = 12

export const PULL_POINTS = {
  MouthLeft: [0.0236, 1.493, 0.1317],
  MouthRight: [-0.0236, 1.493, 0.1317],
  CheekLeft: [0.05, 1.517, 0.108],
  CheekRight: [-0.05, 1.517, 0.108],
  Nose: [0, 1.5266, 0.1587],
  Chin: [0, 1.4554, 0.134],
  LipUpper: [0, 1.5027, 0.1471],
  LipLower: [0, 1.4851, 0.1444],
  BrowLeft: [0.034, 1.584, 0.129],
  BrowRight: [-0.034, 1.584, 0.129],
} satisfies Record<PullPlace, Vec3>

const GRIP_POINTS = {
  gripMouthLeft: PULL_POINTS.MouthLeft,
  gripMouthRight: PULL_POINTS.MouthRight,
  gripCheekLeft: PULL_POINTS.CheekLeft,
  gripCheekRight: PULL_POINTS.CheekRight,
  gripNoseLeft: PULL_POINTS.Nose,
  gripNoseRight: PULL_POINTS.Nose,
} satisfies Record<FaceGrip, Vec3>

/** A finger that lost the skin cannot pull it across the room. */
const MAX_PULL = 0.16
const PULL_BASE = 0.05

function other(place: Vec3): Vec3 {
  return [0 - place[0], place[1], place[2]]
}

function weightOf(value: number | undefined): number {
  return value ?? 0
}

export const EYE: Vec3 = [0.0288, 1.5594, 0.1124]

/** How far an eye turns with a look at full strength, in radians. */
export const EYE_SIDE = (34 * Math.PI) / 180
export const EYE_HEIGHT = (28 * Math.PI) / 180

/** The scan has no eyeballs in its look shapes, only the skin around them. */
function eyesOf(face: FaceWeights): EyeTurns {
  return {
    left: [
      (weightOf(face.eyeLookOutLeft) - weightOf(face.eyeLookInLeft)) * EYE_SIDE,
      (weightOf(face.eyeLookUpLeft) - weightOf(face.eyeLookDownLeft)) * EYE_HEIGHT,
    ],
    right: [
      (weightOf(face.eyeLookInRight) - weightOf(face.eyeLookOutRight)) * EYE_SIDE,
      (weightOf(face.eyeLookUpRight) - weightOf(face.eyeLookDownRight)) * EYE_HEIGHT,
    ],
  }
}

/** The eyeball is slightly smaller, the lids lie on it. */
export const EYE_RADIUS = 0.0165
const CHEEK: Vec3 = [0.044, 1.503, 0.088]
const NOSE: Vec3 = [0, 1.5266, 0.146]
const CHIN: Vec3 = [0, 1.459, 0.118]
const LIPS: Vec3 = [0, 1.494, 0.13]

interface LumpRow {
  weight: number | undefined
  center: Vec3
  radius: number
  grow: number
  move: Vec3
}

function lump(row: LumpRow): SkinLump {
  const { center, radius } = row
  const weight = weightOf(row.weight)

  return { center, radius, grow: row.grow * weight, move: scaleVec(row.move, weight) }
}

/** Skin that swings back past its place is stopped by the teeth. */
const BACK_SWING = 0.3

function lumpsOf(face: FaceWeights): SkinLump[] {
  const eye = { center: EYE, radius: EYE_RADIUS, grow: 1.7, move: [0.008, 0.004, 0.016] as Vec3 }
  const cheek = { center: CHEEK, radius: 0.027, grow: 1.35, move: [0.014, 0.002, 0.004] as Vec3 }

  const rows: LumpRow[] = [
    { weight: face.warpEyeLeft, ...eye },
    { weight: face.warpEyeRight, ...eye, center: other(EYE), move: other(eye.move) },
    { weight: face.warpCheekLeft, ...cheek },
    { weight: face.warpCheekRight, ...cheek, center: other(CHEEK), move: other(cheek.move) },
    { weight: face.warpChin, center: CHIN, radius: 0.02, grow: 0.6, move: [0, -0.02, 0.03] },
    { weight: face.warpLips, center: LIPS, radius: 0.024, grow: 0.65, move: [0, 0, 0.012] },
  ]

  return rows.map(lump).filter((item) => {
    return Math.abs(item.grow) > 0.001
  })
}

function pullsOf(face: FaceWeights): SkinPull[] {
  const pulls = PULL_PLACES.map((place): SkinPull => {
    const [x, y, z] = PULL_AXES.map((axis) => {
      return weightOf(face[`pull${place}${axis}`]) * PULL_METERS
    }) as [number, number, number]

    return { from: PULL_POINTS[place], by: [x, y, z], base: PULL_BASE }
  })

  // The nose becomes a spike, which is a pull at its tip.
  pulls.push({ from: NOSE, by: [0, 0.004, weightOf(face.warpNose) * 0.15], base: 0.03 })

  return pulls.filter((pull) => {
    return Math.hypot(pull.by[0], pull.by[2]) > 0.0002 || Math.abs(pull.by[1]) > 0.005
  })
}

/** Fingertips of both hands on the resting head. Null while a hand is far away. */
export interface FingerTips {
  left: Vec3 | null
  right: Vec3 | null
}

/** Skin between two fingertips and the points they hold. */
export function gripPulls(face: FaceWeights, tips: FingerTips): SkinPull[] {
  return FACE_GRIPS.flatMap((grip) => {
    const raw = weightOf(face[grip])
    const weight = Math.max(raw, raw * BACK_SWING)
    const isLeft = grip.endsWith('Left')
    const side = isLeft ? 'left' : 'right'
    const tip = tips[side]

    if (Math.abs(weight) < 0.001 || !tip) {
      return []
    }

    const from = GRIP_POINTS[grip]
    const way = subVec(tip, from)
    const length = lengthVec(way)

    if (length < 0.001) {
      return []
    }

    return [
      { from, by: scaleVec(way, (Math.min(length, MAX_PULL) / length) * weight), base: PULL_BASE },
    ]
  })
}

/** Effects of a face, without hands and without motion. */
export function skinFieldOf(face: FaceWeights): SkinField {
  const tall = weightOf(face.warpTall)
  const flat = weightOf(face.warpFlat)
  const cone = weightOf(face.warpCone)
  const alien = weightOf(face.warpAlien)
  const swirl = weightOf(face.warpSwirlLeft) - weightOf(face.warpSwirlRight)
  const lumps = lumpsOf(face)

  const rubber = Math.max(
    ...[tall, flat, cone, alien, Math.abs(swirl)].map(Math.abs),
    ...[face.warpEarLeft, face.warpEarRight].map((ear) => {
      return Math.abs(weightOf(ear)) * 0.4
    }),
    ...lumps.map((item) => {
      return Math.abs(item.grow) * 0.3
    }),
  )

  return {
    wide: 1 - tall * 0.3 + flat * 0.42,
    tall: 1 + tall * 0.75 - flat * 0.58,
    cone,
    alien,
    swirl: swirl * 1.05,
    lids: { left: weightOf(face.warpEyeLeft), right: weightOf(face.warpEyeRight) },
    ears: { left: weightOf(face.warpEarLeft), right: weightOf(face.warpEarRight) },
    lumps: lumps.slice(0, MAX_LUMPS),
    eyes: eyesOf(face),
    pulls: pullsOf(face).slice(0, MAX_PULLS),
    touches: [],
    lag: NO_LAG,
    rubber: Math.min(1, rubber),
  }
}
