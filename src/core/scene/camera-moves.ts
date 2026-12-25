import { clamp } from 'lodash-es'
import { z } from 'zod'

/** Motions the camera can make. Every preset is one of these plus parameters. */
const CAMERA_MOVE_KINDS = [
  'static',
  'dolly',
  'truck',
  'pedestal',
  'crane',
  'pan',
  'tilt',
  'roll',
  'orbit',
  'zoom',
  'dolly-zoom',
] as const

export type CameraMoveKind = (typeof CAMERA_MOVE_KINDS)[number]

export const CAMERA_EASES = ['linear', 'in', 'out', 'in-out', 'whip'] as const

export type CameraEase = (typeof CAMERA_EASES)[number]

/**
 * One camera move. `amount` is meters for dolly, truck, pedestal, crane and
 * dolly-zoom, degrees for pan, tilt, roll and orbit, and a factor for zoom.
 */
export const CameraMoveSchema = z.object({
  kind: z.enum(CAMERA_MOVE_KINDS),
  amount: z.number().min(-360).max(360),
  ease: z.enum(CAMERA_EASES),
  shake: z.number().min(0).max(1),
})

export type CameraMove = z.infer<typeof CameraMoveSchema>

export const Vec3Schema = z.tuple([z.number(), z.number(), z.number()])

export type Vec3 = z.infer<typeof Vec3Schema>

/** Where the camera starts: a point to look at, seen from an angle and a distance. */
export const CameraFramingSchema = z.object({
  target: Vec3Schema,
  distance: z.number().min(0.2).max(50),
  azimuthDeg: z.number().min(-360).max(360),
  elevationDeg: z.number().min(-85).max(85),
  fovDeg: z.number().min(5).max(120),
})

export type CameraFraming = z.infer<typeof CameraFramingSchema>

/** Camera at one moment. Y is up, the character faces +Z. */
export interface CameraState {
  position: Vec3
  target: Vec3
  rollDeg: number
  fovDeg: number
}

const MIN_DISTANCE = 0.2
const MIN_FOV = 5
const MAX_FOV = 120
const MIN_ZOOM = 0.1
const DEG = Math.PI / 180

/** Maps linear progress 0..1 to eased progress 0..1. */
export function easeProgress(ease: CameraEase, progress: number): number {
  return EASES[ease](clamp(progress, 0, 1))
}

type EaseFunction = (t: number) => number

function smooth(t: number): number {
  return t * t * (3 - 2 * t)
}

const EASES: Record<CameraEase, EaseFunction> = {
  linear: (t) => {
    return t
  },
  in: (t) => {
    return t * t
  },
  out: (t) => {
    return 1 - (1 - t) ** 2
  },
  'in-out': smooth,

  // Rest, a fast middle, rest.
  whip: (t) => {
    return smooth(clamp((t - 0.35) / 0.3, 0, 1))
  },
}

/** Smooth repeatable noise in -1..1, so a clip renders the same every time. */
function wobble(seconds: number, seed: number): number {
  return (
    Math.sin(seconds * 2.1 + seed) * 0.5 +
    Math.sin(seconds * 4.7 + seed * 2.3) * 0.3 +
    Math.sin(seconds * 9.3 + seed * 4.1) * 0.2
  )
}

function add(a: Vec3, b: Vec3): Vec3 {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
}

function scale(a: Vec3, factor: number): Vec3 {
  return [a[0] * factor, a[1] * factor, a[2] * factor]
}

/** Unit vector from the target to the camera. */
function outward(azimuthDeg: number, elevationDeg: number): Vec3 {
  const azimuth = azimuthDeg * DEG
  const elevation = elevationDeg * DEG

  return [
    Math.sin(azimuth) * Math.cos(elevation),
    Math.sin(elevation),
    Math.cos(azimuth) * Math.cos(elevation),
  ]
}

/** Field of view that shows `ratio` times the height at the same distance. */
function scaledFov(fovDeg: number, ratio: number): number {
  const halfHeight = Math.tan((fovDeg * DEG) / 2) * ratio

  return clamp((2 * Math.atan(halfHeight)) / DEG, MIN_FOV, MAX_FOV)
}

interface MoverInput {
  framing: CameraFraming
  start: CameraState

  /** Eased part of the amount, from 0 to the full amount. */
  done: number

  /** Eased progress 0..1. */
  eased: number
}

type Mover = (input: MoverInput) => Partial<CameraState>

function shifted(start: CameraState, by: Vec3): Partial<CameraState> {
  return { position: add(start.position, by), target: add(start.target, by) }
}

/** A push-in stops here, where a face fills the picture, and never goes into it. */
const FACE_TO_FACE = 0.5

function closer(framing: CameraFraming, done: number): number {
  return Math.max(MIN_DISTANCE, framing.distance - done)
}

function awayFromTarget(framing: CameraFraming, distance: number): Vec3 {
  const { target, azimuthDeg, elevationDeg } = framing

  return add(target, scale(outward(azimuthDeg, elevationDeg), distance))
}

const MOVERS: Record<CameraMoveKind, Mover> = {
  static: () => {
    return {}
  },
  // The whole move gets shorter, so it still slows down at the end instead of hitting a wall.
  dolly: ({ framing, done, eased }) => {
    const room = framing.distance - Math.min(FACE_TO_FACE, framing.distance * 0.6)

    return { position: awayFromTarget(framing, framing.distance - Math.min(done, eased * room)) }
  },
  truck: ({ framing, start, done }) => {
    const azimuth = framing.azimuthDeg * DEG

    return shifted(start, [Math.cos(azimuth) * done, 0, -Math.sin(azimuth) * done])
  },
  pedestal: ({ start, done }) => {
    return shifted(start, [0, done, 0])
  },

  // The subject stays in frame while the camera rises.
  crane: ({ start, done }) => {
    return { position: add(start.position, [0, done, 0]) }
  },
  pan: ({ framing, start, done }) => {
    const aim = outward(framing.azimuthDeg - done, framing.elevationDeg)

    return { target: add(start.position, scale(aim, -framing.distance)) }
  },
  tilt: ({ framing, start, done }) => {
    const aim = outward(framing.azimuthDeg, framing.elevationDeg - done)

    return { target: add(start.position, scale(aim, -framing.distance)) }
  },
  roll: ({ done }) => {
    return { rollDeg: done }
  },
  orbit: ({ framing, done }) => {
    const { azimuthDeg, distance } = framing

    return { position: awayFromTarget({ ...framing, azimuthDeg: azimuthDeg + done }, distance) }
  },
  zoom: ({ framing, done, eased }) => {
    const factor = 1 - eased + done

    return { fovDeg: scaledFov(framing.fovDeg, 1 / Math.max(MIN_ZOOM, factor)) }
  },
  'dolly-zoom': ({ framing, done }) => {
    const distance = closer(framing, done)

    return {
      position: awayFromTarget(framing, distance),
      fovDeg: scaledFov(framing.fovDeg, framing.distance / distance),
    }
  },
}

interface CameraAtParams {
  framing: CameraFraming
  move: CameraMove

  /** 0 at the first frame, 1 at the last. */
  progress: number
  seconds: number
}

/** Camera for one frame, computed from parameters only. */
export function cameraAt(params: CameraAtParams): CameraState {
  const { framing, move, progress, seconds } = params
  const eased = easeProgress(move.ease, progress)

  const start: CameraState = {
    position: awayFromTarget(framing, framing.distance),
    target: framing.target,
    rollDeg: 0,
    fovDeg: framing.fovDeg,
  }

  const moved = MOVERS[move.kind]({ framing, start, eased, done: eased * move.amount })
  const state = { ...start, ...moved }

  if (move.shake === 0) {
    return state
  }

  return shaken(state, { seconds, shake: move.shake, reach: move.shake * framing.distance * 0.03 })
}

interface ShakeInput {
  seconds: number
  shake: number
  reach: number
}

function shaken(state: CameraState, input: ShakeInput): CameraState {
  const { seconds, shake, reach } = input
  const drift = scale([wobble(seconds, 1), wobble(seconds, 2), wobble(seconds, 3)], reach)

  return {
    ...state,
    position: add(state.position, drift),
    target: add(state.target, scale(drift, 0.4)),
    rollDeg: state.rollDeg + wobble(seconds, 4) * shake,
  }
}
