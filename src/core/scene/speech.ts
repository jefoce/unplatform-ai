import { clamp, isNil, round } from 'lodash-es'
import { z } from 'zod'

import { MAX_CLIP_SECONDS } from './clip'
import { FACE_SHAPES, type FaceShape } from './face-shapes'
import type { FaceWeights } from './scene-preset'
import { VoiceLineSchema } from './voice-line'

export const LIP_SYNC_MODEL_ID = 'wav2arkit'

/** What the model reads and writes. */
export const SPEECH_SAMPLE_RATE = 16_000
export const SPEECH_FPS = 30
export const SPEECH_SAMPLE_BYTES = 4

/** Longest voice one request may send. */
export const SPEECH_MAX_BYTES = MAX_CLIP_SECONDS * SPEECH_SAMPLE_RATE * SPEECH_SAMPLE_BYTES

/** Shapes a voice moves. Brows and eyes stay with the expression. */
const SPEECH_SHAPES = FACE_SHAPES.filter((shape) => {
  return shape.startsWith('mouth') || shape.startsWith('jaw') || shape === 'cheekPuff'
})

const MAX_FRAMES = MAX_CLIP_SECONDS * SPEECH_FPS + 1
const MAX_TEXT = Math.ceil((MAX_FRAMES * SPEECH_SHAPES.length) / 3) * 4

/** A mouth moved by a voice. `line` is there when the voice was made from typed text. */
export const SpeechSchema = z.object({
  /** The voice file, a normal upload. */
  audioId: z.uuid(),
  title: z.string().max(200),
  mime: z.string().max(80),
  line: VoiceLineSchema.optional(),

  /** Second of the clip at which the voice starts. */
  start: z.number().min(0).max(MAX_CLIP_SECONDS),

  /** Second of the file at which it starts to play. Above 0 only when the file is longer than the clip. */
  from: z.number().min(0).default(0),

  /** Length of the whole file. */
  length: z.number().min(0).default(0),

  /** Length of the part the mouth was made for. */
  seconds: z.number().positive().max(MAX_CLIP_SECONDS),

  /** How much the mouth moves. 1 is natural. */
  strength: z.number().min(0).max(2),

  /** One byte per shape and frame, as base64. Numbers in JSON would be ten times longer. */
  frames: z.base64().max(MAX_TEXT),
})

export type Speech = z.infer<typeof SpeechSchema>

/** What the server makes from a voice file. */
export type SpeechFrames = Pick<Speech, 'seconds' | 'frames'>

/** The shapes the model leaves slightly open in silence. */
const REST = 0.035

/**
 * The model was made for another head and speaks softly on ours.
 * Tuned by eye on the scanned face.
 */
const GAINS: Partial<Record<FaceShape, number>> = {
  jawOpen: 3,
  mouthClose: 2.4,
  mouthFunnel: 4,
  mouthPucker: 4.5,
  mouthLowerDownLeft: 0.55,
  mouthLowerDownRight: 0.55,
  mouthStretchLeft: 2.4,
  mouthStretchRight: 2.4,
}

/** The model drops the lower lip where a real jaw would drop too. */
const JAW_BY_LIP = 0.4

/** Lips are sealed for "m" and "b" only. Beyond this drop of the lower lip it is an "oo". */
const SEALED_LIP = 0.14

/** Packs model output, `FACE_SHAPES.length` numbers per frame, into the stored text. */
export function packSpeech(values: Float32Array): string {
  const frames = Math.min(MAX_FRAMES, Math.floor(values.length / FACE_SHAPES.length))
  let text = ''

  for (let frame = 0; frame < frames; frame += 1) {
    for (const shape of SPEECH_SHAPES) {
      const value = values[frame * FACE_SHAPES.length + FACE_SHAPES.indexOf(shape)] ?? 0

      text += String.fromCharCode(Math.round(clamp(value, 0, 1) * 255))
    }
  }

  return btoa(text)
}

/** Unpacked once per voice, because every frame of the picture reads it. */
const unpacked = new WeakMap<Speech, string>()

function bytesOf(speech: Speech): string {
  const known = unpacked.get(speech)

  if (!isNil(known)) {
    return known
  }

  const bytes = atob(speech.frames)

  unpacked.set(speech, bytes)

  return bytes
}

const FADE_SECONDS = 0.12

/** 0 outside of the voice, 1 inside, with soft ends. */
function presence(speech: Speech, seconds: number): number {
  const into = seconds - speech.start
  const left = speech.start + speech.seconds - seconds

  return clamp(Math.min(into, left) / FADE_SECONDS, 0, 1)
}

/** What the voice alone does with the mouth at a second of the clip. */
export function speechAt(speech: Speech, seconds: number): FaceWeights {
  const share = presence(speech, seconds) * speech.strength

  if (share === 0) {
    return {}
  }

  const bytes = bytesOf(speech)
  const last = Math.max(0, Math.floor(bytes.length / SPEECH_SHAPES.length) - 1)
  const place = clamp((seconds - speech.start) * SPEECH_FPS, 0, last)
  const frame = Math.floor(place)
  const face: FaceWeights = {}

  for (const [index, shape] of SPEECH_SHAPES.entries()) {
    const now = bytes.charCodeAt(frame * SPEECH_SHAPES.length + index)
    const next = bytes.charCodeAt(Math.min(last, frame + 1) * SPEECH_SHAPES.length + index)
    const value = (now + (next - now) * (place - frame)) / 255
    const weight = Math.max(0, value - REST) * (GAINS[shape] ?? 1) * share

    if (weight > 0) {
      face[shape] = Math.min(1, weight)
    }
  }

  const lip = face.mouthLowerDownLeft ?? 0
  const jaw = (face.jawOpen ?? 0) + lip * JAW_BY_LIP
  const seal = (face.mouthClose ?? 0) - Math.max(0, lip - SEALED_LIP) * 2

  return { ...face, jawOpen: Math.min(1, jaw), mouthClose: Math.max(0, seal) }
}

const JAW_INDEX = SPEECH_SHAPES.indexOf('jawOpen')
const LIP_INDEX = SPEECH_SHAPES.indexOf('mouthLowerDownLeft')

interface OpennessParams {
  speech: Speech
  seconds: number
  span: number
}

/** How open the mouth is on average around a second, straight from the stored numbers. */
function openness(params: OpennessParams): number {
  const { speech, seconds, span } = params
  const bytes = bytesOf(speech)
  const frames = Math.floor(bytes.length / SPEECH_SHAPES.length)
  const middle = Math.round((seconds - speech.start) * SPEECH_FPS)
  const reach = Math.max(1, Math.round((span * SPEECH_FPS) / 2))
  let sum = 0

  for (let frame = middle - reach; frame <= middle + reach; frame += 1) {
    if (frame >= 0 && frame < frames) {
      const start = frame * SPEECH_SHAPES.length

      sum += bytes.charCodeAt(start + JAW_INDEX) * 2 + bytes.charCodeAt(start + LIP_INDEX)
    }
  }

  return sum / 255 / (reach * 2 + 1)
}

/** `presence` is 0 outside of the voice and 1 inside. */
interface VoiceStress {
  presence: number

  /** Above 0 on a stressed word, up to about 0.6. */
  accent: number
}

/** Where a speaker puts weight. People nod and lift their brows on those words. */
export function voiceStress(speech: Speech, seconds: number): VoiceStress {
  const share = presence(speech, seconds)

  if (share === 0) {
    return { presence: 0, accent: 0 }
  }

  const accent = openness({ speech, seconds, span: 0.2 }) - openness({ speech, seconds, span: 1.2 })

  return { presence: share, accent: clamp(accent, -0.15, 0.6) * share }
}

/** Shapes that say what someone feels. Words are spoken with them, not instead of them. */
const FEELINGS = ['mouthSmile', 'mouthFrown', 'mouthDimple']

function isFeeling(shape: FaceShape): boolean {
  return FEELINGS.some((name) => {
    return shape.startsWith(name)
  })
}

interface VoiceMoment {
  speech: Speech
  seconds: number
}

/** Lets a voice move the mouth of an expression. An open or pursed mouth gives way to the words. */
export function speakOver(face: FaceWeights, moment: VoiceMoment): void {
  const { speech, seconds } = moment
  const spoken = speechAt(speech, seconds)
  const give = 1 - 0.65 * presence(speech, seconds)

  for (const shape of SPEECH_SHAPES) {
    const isKept = isFeeling(shape)
    const keep = isKept ? 1 : give
    const weight = (face[shape] ?? 0) * keep + (spoken[shape] ?? 0)

    if (weight > 0) {
      face[shape] = Math.min(1, weight)
    }
  }
}

/** Shortest clip in which the whole file is heard, as far as a clip can be that long. */
export function secondsFor(speech: Speech): number {
  return Math.min(MAX_CLIP_SECONDS, Math.ceil(speech.start + fileSeconds(speech)))
}

function fileSeconds(speech: Pick<Speech, 'from' | 'length' | 'seconds'>): number {
  return Math.max(speech.length, speech.from + speech.seconds)
}

/** Which part of a voice plays, and when. */
export type VoicePlace = Pick<Speech, 'start' | 'from'>

/** The voice seen as one long track: where its first second lies on the clip. Below 0 it is cut. */
export function trackOffset(place: VoicePlace): number {
  return place.start - place.from
}

interface TrackLengths {
  length: number
  clipSeconds: number
}

/**
 * Where a track may be moved to. A short voice stays inside the clip. A long one
 * always fills it, so moving it picks the part that is heard.
 */
export function placeTrack(offset: number, lengths: TrackLengths): VoicePlace {
  const room = lengths.clipSeconds - lengths.length
  const kept = clamp(offset, Math.min(0, room), Math.max(0, room))

  return { start: round(Math.max(0, kept), 2) + 0, from: round(Math.max(0, -kept), 2) + 0 }
}
