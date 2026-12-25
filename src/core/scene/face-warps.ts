import { type FACE_SHAPES } from './face-shapes'

/** Changes a real face cannot make. 0 is a normal head, 1 the full effect. */
const FACE_WARPS = [
  'warpTall',
  'warpFlat',
  'warpCone',
  'warpAlien',
  'warpSwirlLeft',
  'warpSwirlRight',
  'warpEyeLeft',
  'warpEyeRight',
  'warpCheekLeft',
  'warpCheekRight',
  'warpNose',
  'warpEarLeft',
  'warpEarRight',
  'warpChin',
  'warpLips',
] as const

/** A finger of the hand on the same side holds the skin there and takes it along. */
export const FACE_GRIPS = [
  'gripMouthLeft',
  'gripMouthRight',
  'gripCheekLeft',
  'gripCheekRight',
  'gripNoseLeft',
  'gripNoseRight',
] as const

/** Places where skin can be pulled by hand. */
export const PULL_PLACES = [
  'MouthLeft',
  'MouthRight',
  'CheekLeft',
  'CheekRight',
  'Nose',
  'Chin',
  'LipUpper',
  'LipLower',
  'BrowLeft',
  'BrowRight',
] as const

export type PullPlace = (typeof PULL_PLACES)[number]

/** To the person's left, up, and away from the face. */
export const PULL_AXES = ['X', 'Y', 'Z'] as const

type PullAxis = (typeof PULL_AXES)[number]

export type FacePull = `pull${PullPlace}${PullAxis}`

/** Pulls go both ways, from -1 to 1. 1 is `PULL_METERS`. */
const FACE_PULLS = PULL_PLACES.flatMap((place) => {
  return PULL_AXES.map((axis): FacePull => {
    return `pull${place}${axis}`
  })
})

/** How far a full pull goes on a life-size head. */
export const PULL_METERS = 0.12

/** Everything that stretches skin. It moves on springs, not on muscles. */
export const SOFT_NAMES = [...FACE_WARPS, ...FACE_GRIPS, ...FACE_PULLS] as const

type FaceWarp = (typeof FACE_WARPS)[number]

export type FaceGrip = (typeof FACE_GRIPS)[number]
export type SoftName = FaceWarp | FaceGrip | FacePull

/** Anything a face key can hold. */
export type FaceName = (typeof FACE_SHAPES)[number] | SoftName

const SOFT_SET: ReadonlySet<string> = new Set(SOFT_NAMES)
const PULL_SET: ReadonlySet<string> = new Set(FACE_PULLS)

export function isSoftName(name: string): name is SoftName {
  return SOFT_SET.has(name)
}

export function isPullName(name: string): name is FacePull {
  return PULL_SET.has(name)
}
