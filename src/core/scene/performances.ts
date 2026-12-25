import type { BodyPose } from './body-pose'
import type { Vec3 } from './camera-moves'
import { type CharacterBody, poseAt } from './character-body'
import { EXPRESSION_PRESETS } from './expression-presets'
import type { FaceShape } from './face-shapes'
import { withKey } from './key-track'
import { change } from './pose-builder'
import type { FaceWeights } from './scene-preset'

/** Where the eyes go, -1 to 1: right to left, down to up. */
type Gaze = [side: number, height: number]

/** One acted moment: what the face shows, where head and eyes point. */
export interface Beat {
  seconds: number
  face: string
  head: Vec3
  gaze?: Gaze

  /** Single muscles on top, for a face that is not one of the ready ones. */
  muscles?: FaceWeights
}

/** A short piece of acting. It becomes normal face and pose keys. */
export interface Performance {
  id: string
  title: string
  beats: Beat[]

  /** The beat for the picture on the tile. */
  cover: number
}

const TURN_SECONDS = 0.5

function eyes(gaze: Gaze | undefined): FaceWeights {
  const [side, height] = gaze ?? [0, 0]

  const weights: [FaceShape, number][] = [
    ['eyeLookOutLeft', side],
    ['eyeLookInRight', side],
    ['eyeLookInLeft', -side],
    ['eyeLookOutRight', -side],
    ['eyeLookUpLeft', height],
    ['eyeLookUpRight', height],
    ['eyeLookDownLeft', -height],
    ['eyeLookDownRight', -height],
  ]

  return Object.fromEntries(
    weights.filter(([, weight]) => {
      return weight > 0
    }),
  )
}

export function beatFace(beat: Beat): FaceWeights {
  const preset = EXPRESSION_PRESETS.find((candidate) => {
    return candidate.id === beat.face
  })

  return { ...preset?.weights, ...eyes(beat.gaze), ...beat.muscles }
}

/** The whole upper body takes part in a turn of the head, the head most of all. */
export function beatPose(base: BodyPose, beat: Beat): BodyPose {
  const [bend, turn, lean] = beat.head

  return change(base, {
    turns: {
      spine_02: [bend * 0.12, turn * 0.16, lean * -0.12],
      spine_03: [bend * 0.16, turn * 0.2, lean * -0.12],
      neck_01: [bend * 0.36, turn * 0.32, lean * 0.45],
      head: [bend * 0.5, turn * 0.48, lean * 0.65],
      clavicle_l: [0, 0, Math.max(0, lean) * 0.35],
      clavicle_r: [0, 0, Math.min(0, lean) * 0.35],
    },
  })
}

type BeatRow = [seconds: number, face: string, head: Vec3, gaze?: Gaze, muscles?: FaceWeights]

function acted([id, title, cover]: PerformanceRow, rows: BeatRow[]): Performance {
  return {
    id,
    title,
    cover,
    beats: rows.map(([seconds, face, head, gaze, muscles]) => {
      return { seconds, face, head, gaze, muscles }
    }),
  }
}

/**
 * A scream is never even: one eye closes more, the jaw goes to one side and the
 * nose pulls up harder there.
 */
const CLENCHED: FaceWeights = {
  browDownLeft: 0.7,
  browDownRight: 0.85,
  browInnerUp: 0.15,
  eyeSquintLeft: 0.3,
  eyeSquintRight: 0.5,
  eyeWideLeft: 0.2,
  noseSneerLeft: 0.35,
  noseSneerRight: 0.55,
  mouthStretchLeft: 0.35,
  mouthStretchRight: 0.22,
  mouthUpperUpLeft: 0.3,
  mouthUpperUpRight: 0.42,
  mouthLowerDownLeft: 0.5,
  mouthLowerDownRight: 0.42,
  jawOpen: 0.05,
}

const SCREAM: FaceWeights = {
  browDownLeft: 0.75,
  browDownRight: 1,
  eyeSquintLeft: 0.5,
  eyeSquintRight: 0.9,
  eyeBlinkRight: 0.25,
  cheekSquintLeft: 0.35,
  cheekSquintRight: 0.7,
  noseSneerLeft: 0.5,
  noseSneerRight: 0.8,
  mouthStretchLeft: 0.3,
  mouthStretchRight: 0.12,
  mouthUpperUpLeft: 0.35,
  mouthUpperUpRight: 0.5,
  mouthLowerDownLeft: 0.55,
  mouthLowerDownRight: 0.42,
  jawOpen: 0.62,
  jawLeft: 0.14,
}

type PerformanceRow = [id: string, title: string, cover: number]

export const PERFORMANCES: readonly Performance[] = [
  acted(
    ['happy', 'Getting happy', 3],
    [
      [0, 'neutral', [6, 0, 0], [0, 0.2]],
      [1, 'smirk', [4, -10, -3], [-0.2, 0.1]],
      [1.8, 'smile', [0, 8, 4]],
      [2.6, 'laugh', [-6, -6, -4]],
      [3.8, 'grin', [-2, 4, 4]],
      [4.6, 'smile', [0, -4, 2]],
    ],
  ),
  acted(
    ['flirty', 'Flirting', 2],
    [
      [0, 'neutral', [6, 18, 0], [0.5, -0.3]],
      [1.1, 'smirk', [5, 10, 5], [-0.5, 0.2]],
      [2, 'wink', [2, -4, 7]],
      [2.8, 'smile', [4, -8, 6], [0, -0.4]],
      [3.8, 'kiss', [3, 4, 5]],
      [4.7, 'smirk', [0, 14, -2], [-0.5, 0]],
    ],
  ),
  acted(
    ['shock', 'Bad news', 3],
    [
      [0, 'neutral', [0, 0, 0]],
      [0.8, 'surprised', [-5, 0, 0]],
      [1.9, 'afraid', [-2, 6, -3], [0.3, 0]],
      [2.8, 'worried', [6, -6, 3], [0, -0.4]],
      [3.8, 'sad', [12, 0, 4]],
      [4.8, 'closed-eyes', [14, 4, 5]],
    ],
  ),
  acted(
    ['anger', 'Getting angry', 2],
    [
      [0, 'focused', [2, 0, 0]],
      [1, 'doubtful', [0, 8, 5]],
      [2, 'angry', [8, 2, 0], [0, 0.25]],
      [3, 'focused', [-2, -12, 3], [-0.4, 0]],
      [4, 'angry', [9, 4, -2], [0, 0.3]],
    ],
  ),
  acted(
    ['scream', 'Scream', 4],
    [
      [0, 'neutral', [6, -8, -3], [0, -0.2]],
      [0.9, 'worried', [2, 6, 3]],
      [1.6, 'neutral', [5, 2, 2], [0, 0.15], CLENCHED],
      [2.3, 'neutral', [-7, 9, 6], undefined, SCREAM],
      [
        3.1,
        'neutral',
        [-13, 16, 9],
        undefined,
        { ...SCREAM, jawOpen: 0.76, eyeBlinkLeft: 0.3, eyeBlinkRight: 0.75 },
      ],
      [3.9, 'neutral', [4, 4, 3], undefined, { ...CLENCHED, jawOpen: 0.12 }],
      [4.7, 'tired', [15, -4, 2], [0, -0.3], { jawOpen: 0.1 }],
    ],
  ),
  acted(
    ['nervous', 'Nervous', 1],
    [
      [0, 'worried', [2, 0, 0], [0.5, 0]],
      [0.9, 'afraid', [0, -8, 3], [0.6, 0]],
      [1.8, 'worried', [6, 10, -2], [-0.6, -0.2]],
      [2.7, 'smile', [0, 0, 4]],
      [3.6, 'worried', [2, 8, -3], [-0.5, 0]],
      [4.5, 'afraid', [2, -8, 2], [0.6, 0]],
    ],
  ),
  acted(
    ['thinking', 'Working it out', 1],
    [
      [0, 'focused', [8, 0, 0], [0, -0.4]],
      [1.1, 'thinking', [-4, 12, 5]],
      [2.2, 'doubtful', [0, -8, -6], [-0.4, 0]],
      [3.2, 'thinking', [-3, -10, 4]],
      [4, 'surprised', [-5, 0, 0]],
      [4.8, 'grin', [0, 4, 3]],
    ],
  ),
  acted(
    ['bored', 'Bored', 1],
    [
      [0, 'neutral', [0, -12, 6], [-0.5, 0]],
      [1.2, 'tired', [6, 8, 7], [0, -0.3]],
      [2.3, 'doubtful', [-2, 4, 4], [0.4, 0.2]],
      [3.5, 'tired', [6, -6, -5]],
      [4.6, 'closed-eyes', [12, 0, 8]],
    ],
  ),
]

interface PerformParams {
  body: CharacterBody
  performance: Performance

  /** Where it starts. Earlier keys stay. */
  at: number
  clipSeconds: number
}

/** Writes the acting as keys from `at` on, squeezed or stretched to the end of the clip. */
export function perform(params: PerformParams): CharacterBody {
  const { body, performance, at, clipSeconds } = params
  const start = at > 0.8 ? 0 : at
  const base = poseAt(body, start)
  const last = performance.beats.at(-1)?.seconds ?? 1
  const room = (1 - start) * clipSeconds

  // The last beat stays readable for a moment before the clip ends.
  const pace = (room - Math.min(0.4, room * 0.1)) / last

  let faceKeys = body.faceKeys.filter((key) => {
    return key.at < start
  })

  let poseKeys = body.poseKeys.filter((key) => {
    return key.at < start
  })

  let held: BodyPose | null = null

  for (const beat of performance.beats) {
    const seconds = beat.seconds * pace
    const time = Math.min(1, start + seconds / clipSeconds)
    const pose = beatPose(base, beat)
    const turnStart = time - TURN_SECONDS / clipSeconds
    const isLate = turnStart > (poseKeys.at(-1)?.at ?? 0) + 0.02

    faceKeys = withKey(faceKeys, { at: time, weights: beatFace(beat) })

    // The head rests between turns instead of floating all the time.
    if (held && isLate) {
      poseKeys = withKey(poseKeys, { at: turnStart, pose: held })
    }

    poseKeys = withKey(poseKeys, { at: time, pose })
    held = pose
  }

  return {
    ...body,
    faceKeys,
    poseKeys,
    faceLoop: 'none',
    isBlinking: true,
  }
}
