import { clamp } from 'lodash-es'

import { chance } from './chance'
import { actedFace, type CharacterBody, type FaceLoop } from './character-body'
import { turnedEyes } from './eye-turn'
import { actedShape, lidsFor, lifeAt } from './face-acting'
import type { FaceShape } from './face-shapes'
import { curveAt } from './key-track'
import type { ClipMoment } from './object-motion'
import { bridged } from './pose-bridge'
import type { FaceWeights } from './scene-preset'
import { headTurns, softFace } from './skin-physics'
import { speakOver, type Speech, speechAt, voiceStress } from './speech'

const SYLLABLE_SECONDS = 0.15
const PHRASE_SECONDS = 2.1
const PAUSE_SECONDS = 0.4
const BLINK_SECONDS = 0.18

/** Mouth shapes of speech: "ah", "ee", "oh", "oo", "f" and closed lips. */
const MOUTHS: readonly FaceWeights[] = [
  { jawOpen: 0.42, mouthLowerDownLeft: 0.3, mouthLowerDownRight: 0.3 },
  {
    jawOpen: 0.14,
    mouthStretchLeft: 0.4,
    mouthStretchRight: 0.4,
    mouthSmileLeft: 0.2,
    mouthSmileRight: 0.2,
  },
  { jawOpen: 0.3, mouthFunnel: 0.6 },
  { jawOpen: 0.1, mouthPucker: 0.75 },
  { jawOpen: 0.06, mouthRollLower: 0.6, mouthUpperUpLeft: 0.25, mouthUpperUpRight: 0.25 },
  { mouthPressLeft: 0.4, mouthPressRight: 0.4 },
]

const CLOSED: FaceWeights = {}

function mouthOf(step: number): FaceWeights {
  const isPause = (step * SYLLABLE_SECONDS) % PHRASE_SECONDS > PHRASE_SECONDS - PAUSE_SECONDS

  if (isPause) {
    return CLOSED
  }

  return MOUTHS[Math.floor(chance(step) * MOUTHS.length)] ?? CLOSED
}

function mixWeights(from: FaceWeights, to: FaceWeights): (share: number) => FaceWeights {
  return (share) => {
    const mixed: FaceWeights = {}

    for (const shape of Object.keys({ ...from, ...to }) as FaceShape[]) {
      const start = from[shape] ?? 0

      mixed[shape] = start + ((to[shape] ?? 0) - start) * share
    }

    return mixed
  }
}

function talk(seconds: number): FaceWeights {
  const step = Math.floor(seconds / SYLLABLE_SECONDS)
  const share = seconds / SYLLABLE_SECONDS - step

  return {
    ...mixWeights(mouthOf(step), mouthOf(step + 1))(share * share * (3 - 2 * share)),
    browInnerUp: 0.18 * (1 + Math.sin(seconds * 2.3)),
  }
}

function wave(seconds: number, perSecond: number): number {
  return (1 + Math.sin(seconds * perSecond * Math.PI * 2)) / 2
}

function laugh(seconds: number): FaceWeights {
  const beat = wave(seconds, 4.2)

  return {
    jawOpen: 0.28 + beat * 0.26,
    mouthSmileLeft: 0.85,
    mouthSmileRight: 0.85,
    cheekSquintLeft: 0.5 + beat * 0.3,
    cheekSquintRight: 0.5 + beat * 0.3,
    eyeSquintLeft: 0.6,
    eyeSquintRight: 0.6,
  }
}

function sob(seconds: number): FaceWeights {
  const shake = wave(seconds, 5.5) * wave(seconds, 0.6)

  return {
    jawOpen: 0.08 + shake * 0.2,
    mouthFrownLeft: 0.4,
    mouthFrownRight: 0.4,
    mouthShrugLower: 0.15 + shake * 0.3,
    browInnerUp: 0.8,
    eyeSquintLeft: 0.6 + shake * 0.3,
    eyeSquintRight: 0.6 + shake * 0.3,
  }
}

function chew(seconds: number): FaceWeights {
  const side = Math.sin(seconds * 1.6 * Math.PI * 2)

  return {
    jawOpen: 0.05 + wave(seconds, 1.6) * 0.12,
    jawLeft: Math.max(0, side) * 0.35,
    jawRight: Math.max(0, -side) * 0.35,
    mouthPressLeft: 0.35,
    mouthPressRight: 0.35,
    cheekPuff: 0.12,
  }
}

/** Eyes jump to a new spot, hold, and jump again. */
function dart(seconds: number): FaceWeights {
  const step = Math.floor(seconds / 0.7)
  const side = chance(step) * 2 - 1
  const height = chance(step + 40) * 2 - 1

  return {
    eyeLookOutLeft: Math.max(0, side) * 0.8,
    eyeLookInRight: Math.max(0, side) * 0.8,
    eyeLookInLeft: Math.max(0, -side) * 0.8,
    eyeLookOutRight: Math.max(0, -side) * 0.8,
    eyeLookUpLeft: Math.max(0, height) * 0.4,
    eyeLookUpRight: Math.max(0, height) * 0.4,
    eyeLookDownLeft: Math.max(0, -height) * 0.4,
    eyeLookDownRight: Math.max(0, -height) * 0.4,
  }
}

const LOOPS: Record<FaceLoop, (seconds: number) => FaceWeights> = {
  none: () => {
    return CLOSED
  },
  talk,
  laugh,
  sob,
  chew,
  dart,
}

/** One blink in every three seconds, at an uneven moment. */
function blinkAt(seconds: number): number {
  const slot = Math.floor(seconds / 3)
  const start = slot * 3 + 0.9 + chance(slot + 7) * 1.6
  const share = (seconds - start) / BLINK_SECONDS

  if (share <= 0 || share >= 1) {
    return 0
  }

  return Math.sin(share * Math.PI)
}

function addTo(face: FaceWeights, extra: FaceWeights): void {
  for (const [name, weight] of Object.entries(extra)) {
    const shape = name as FaceShape

    face[shape] = clamp((face[shape] ?? 0) + weight, 0, 1)
  }
}

function isPlainStill(body: CharacterBody): boolean {
  return body.faceKeys.length === 1 && body.faceLoop === 'none' && !body.isBlinking && !body.speech
}

/** How open the mouth is at any second, to know how the cheeks shake. */
export function jawOver(body: CharacterBody, clipSeconds: number): (seconds: number) => number {
  const keys = body.faceKeys.map((key) => {
    return { seconds: key.at * clipSeconds, weights: key.weights }
  })

  return (seconds) => {
    const loop = LOOPS[body.faceLoop](seconds).jawOpen ?? 0
    const spoken = (body.speech && speechAt(body.speech, seconds).jawOpen) ?? 0

    return actedShape({ keys, seconds }, 'jawOpen') + loop + spoken
  }
}

/** Brows go up on the words that matter. */
function stressedBrows(speech: Speech, seconds: number): FaceWeights {
  const lift = Math.max(0, voiceStress(speech, seconds).accent - 0.06) * 0.7

  return { browInnerUp: lift, browOuterUpLeft: lift, browOuterUpRight: lift * 0.9 }
}

/** The eyes are where the head will be this much later. */
const EYE_LEAD_SECONDS = 0.17

/** Degrees the head still has to go for eyes turned all the way. */
const FULL_LOOK_DEG = 34

interface LookAheadParams {
  body: CharacterBody
  moment: ClipMoment
}

/** Eyes arrive first and wait for the head, as when people look at something new. */
function lookAhead(face: FaceWeights, params: LookAheadParams): void {
  const { body, moment } = params

  if (body.isAlive === false || body.poseKeys.length === 1) {
    return
  }

  const keys = headTurns(bridged(body, moment.clipSeconds))
  const later = (moment.seconds + EYE_LEAD_SECONDS) / moment.clipSeconds
  const [bend = 0, turn = 0] = curveAt({ keys, at: moment.at })
  const [nextBend = 0, nextTurn = 0] = curveAt({ keys, at: Math.min(1, later) })
  const side = clamp((nextTurn - turn) / FULL_LOOK_DEG, -0.7, 0.7)
  const height = clamp((bend - nextBend) / FULL_LOOK_DEG, -0.5, 0.5)

  Object.assign(face, turnedEyes(face, { side, height }))
}

/** `eyes` say where the eyes are, for someone who looks at something. */
interface FaceTime extends ClipMoment {
  eyes?: FaceWeights
}

/** The face the camera sees: keys, live motion, lids, tiny moves and blinks together. */
export function faceAt(body: CharacterBody, moment: FaceTime): FaceWeights {
  const { faceLoop, isBlinking, speech } = body
  const { seconds } = moment
  const face: FaceWeights = { ...actedFace(body, moment), ...softFace(body, moment) }

  if (moment.eyes) {
    Object.assign(face, moment.eyes)
  } else {
    lookAhead(face, { body, moment })
  }

  addTo(face, lidsFor(face))

  if (isPlainStill(body)) {
    return face
  }

  for (const [name, weight] of Object.entries(LOOPS[faceLoop](seconds))) {
    const shape = name as FaceShape

    // An open mouth of the expression stays open a little, words move on top of it.
    face[shape] = clamp((face[shape] ?? 0) * 0.5 + weight, 0, 1)
  }

  if (speech) {
    speakOver(face, { speech, seconds })
    addTo(face, stressedBrows(speech, seconds))
  }

  if (isBlinking) {
    const blink = blinkAt(seconds)

    addTo(face, lifeAt(seconds, face))
    face.eyeBlinkLeft = Math.max(face.eyeBlinkLeft ?? 0, blink)
    face.eyeBlinkRight = Math.max(face.eyeBlinkRight ?? 0, blink)
  }

  return face
}
