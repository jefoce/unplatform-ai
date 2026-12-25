import { describe, expect, it, vi } from 'vitest'

import type { CharacterBody } from '../src/core/scene/character-body'
import { faceAt } from '../src/core/scene/face-motion'
import { FACE_SHAPES, type FaceShape } from '../src/core/scene/face-shapes'
import { STANDING } from '../src/core/scene/pose-builder'
import { SceneDocumentSchema, voicesOf } from '../src/core/scene/scene-document'
import { pictureText } from '../src/core/scene/scene-settings'
import {
  packSpeech,
  secondsFor,
  type Speech,
  SPEECH_FPS,
  speechAt,
  SpeechSchema,
} from '../src/core/scene/speech'
import { toStill } from '../src/core/scene/still-shot'
import { wavFile } from '../src/core/scene/wav-file'
import { clipSound } from '../src/features/scene/scene-sound'
import { documentOf, settingsOf } from './helpers/scene'

const CLIP = 5

type Frame = Partial<Record<FaceShape, number>>

/** One second of silence, then one second with the same mouth. */
function voiceOf(mouth: Frame, change: Partial<Speech> = {}): Speech {
  const values = new Float32Array(SPEECH_FPS * 2 * FACE_SHAPES.length)

  for (let frame = SPEECH_FPS; frame < SPEECH_FPS * 2; frame += 1) {
    for (const [shape, value] of Object.entries(mouth)) {
      values[frame * FACE_SHAPES.length + FACE_SHAPES.indexOf(shape as FaceShape)] = value
    }
  }

  return {
    audioId: '11111111-1111-4111-8111-111111111111',
    title: 'hello.wav',
    mime: 'audio/wav',
    start: 0,
    seconds: 2,
    strength: 1,
    from: 0,
    length: 2,
    frames: packSpeech(values),
    ...change,
  }
}

function bodyOf(speech: Speech, change: Partial<CharacterBody> = {}): CharacterBody {
  return {
    poseKeys: [{ at: 0, pose: STANDING }],
    faceKeys: [{ at: 0, weights: {} }],
    faceLoop: 'none',
    isBlinking: false,
    speech,
    ...change,
  }
}

function moment(seconds: number) {
  return { seconds, at: seconds / CLIP, clipSeconds: CLIP }
}

describe('voice to mouth', () => {
  it('is still in silence, moves with the words, and rests after them', () => {
    const body = bodyOf(voiceOf({ jawOpen: 0.15 }))

    expect(faceAt(body, moment(0.5)).jawOpen ?? 0).toBe(0)
    expect(faceAt(body, moment(1.5)).jawOpen).toBeGreaterThan(0.2)
    expect(faceAt(body, moment(3)).jawOpen ?? 0).toBe(0)
  })

  it('starts when it is told to, whatever the length of the clip', () => {
    const late = voiceOf({ jawOpen: 0.15 }, { start: 2 })

    expect(speechAt(late, 1.5)).toEqual({})
    expect(speechAt(late, 3.5).jawOpen).toBeGreaterThan(0.2)
    expect(secondsFor(late)).toBe(4)
    expect(secondsFor({ ...late, start: 14 })).toBe(15)
  })

  it('seals the lips for "m" and opens them for "oo"', () => {
    const seal = speechAt(voiceOf({ mouthClose: 0.12, mouthLowerDownLeft: 0.2 }), 1.5)

    const round = speechAt(
      voiceOf({ mouthClose: 0.15, mouthLowerDownLeft: 0.68, mouthPucker: 0.19 }),
      1.5,
    )

    expect(seal.mouthClose).toBeGreaterThan(0.1)
    expect(round.mouthClose).toBe(0)
    expect(round.mouthPucker).toBeGreaterThan(0.5)
  })

  it('keeps the feeling while speaking, and never leaves the range of a shape', () => {
    const speech = voiceOf({ jawOpen: 1, mouthPucker: 1, mouthLowerDownLeft: 1 }, { strength: 2 })
    const weights = { mouthSmileLeft: 0.7, jawOpen: 0.9, browInnerUp: 0.5 }
    const face = faceAt(bodyOf(speech, { faceKeys: [{ at: 0, weights }] }), moment(1.5))

    expect(face.mouthSmileLeft).toBe(0.7)
    // Stressed words lift the brows on top of the feeling.
    expect(face.browInnerUp).toBeGreaterThanOrEqual(0.5)

    for (const value of Object.values(face)) {
      expect(value).toBeGreaterThanOrEqual(0)
      expect(value).toBeLessThanOrEqual(1)
    }

    const muted = voiceOf({ jawOpen: 0.2 }, { strength: 0 })

    expect(faceAt(bodyOf(muted), moment(1.5)).jawOpen ?? 0).toBe(0)
  })

  it('refuses frames that are not base64 or longer than a clip', () => {
    const speech = voiceOf({})

    expect(SpeechSchema.safeParse(speech).success).toBe(true)
    expect(SpeechSchema.safeParse({ ...speech, frames: 'not base64!' }).success).toBe(false)
    expect(SpeechSchema.safeParse({ ...speech, frames: 'A'.repeat(80_000) }).success).toBe(false)
  })
})

function speakingScene(speech: Speech, isHidden = false) {
  const settings = settingsOf(documentOf('studio'))

  const person = {
    id: 'speaker',
    itemId: 'mannequin',
    color: 'grey' as const,
    keys: [
      {
        at: 0,
        position: [0, 0, 0] as [number, number, number],
        turnDeg: [0, 0, 0] as [number, number, number],
        scale: [1, 1, 1] as [number, number, number],
      },
    ],
    isSmooth: false,
    isFacingPath: false,
    loop: 'none' as const,
    isHidden,
    body: bodyOf(speech),
  }

  return { ...settings, document: { ...settings.document, objects: [person] } }
}

describe('voice in a scene', () => {
  it('is heard unless the person is hidden or speaks after the end', () => {
    const speech = voiceOf({ jawOpen: 0.2 })

    expect(voicesOf(speakingScene(speech).document)).toEqual([speech])
    expect(voicesOf(speakingScene(speech, true).document)).toEqual([])
    expect(voicesOf(speakingScene({ ...speech, start: 15 }).document)).toEqual([])
  })

  it('needs its own file for another voice', () => {
    const speech = voiceOf({ jawOpen: 0.2 })
    const first = pictureText(speakingScene(speech))

    expect(pictureText(speakingScene({ ...speech, start: 1 }))).not.toBe(first)
    expect(pictureText(speakingScene(speech))).toBe(first)
  })

  it('can be left out of the clip, which is then another file', async () => {
    const settings = speakingScene(voiceOf({ jawOpen: 0.2 }))
    const muted = { ...settings, document: { ...settings.document, isMuted: true } }

    expect(await clipSound(muted.document)).toBeNull()
    expect(pictureText(muted)).not.toBe(pictureText(settings))
    expect(SceneDocumentSchema.parse(muted.document).isMuted).toBe(true)
  })

  it('leaves the spoken mouth and the build in a frozen shot, without the voice', () => {
    const { document } = speakingScene(voiceOf({ jawOpen: 0.2 }))
    const [speaker] = document.objects
    const build = { arms: { fat: 0.5, muscle: 0 } }

    if (speaker?.body) {
      speaker.body.build = build
    }

    const [person] = toStill(document, 1.5 / document.format.seconds).objects

    expect(person?.body?.build).toEqual(build)

    expect(person?.body?.speech).toBeUndefined()
    expect(person?.body?.faceKeys[0]?.weights.jawOpen).toBeGreaterThan(0.2)
  })
})

describe('sound of a clip', () => {
  it('writes a normal WAV file', () => {
    const file = Buffer.from(wavFile([Float32Array.of(0, 1, -2), Float32Array.of(0, 0, 0)], 48_000))

    expect(file.toString('latin1', 0, 4)).toBe('RIFF')
    expect(file.toString('latin1', 8, 16)).toBe('WAVEfmt ')
    expect(file.readUInt16LE(22)).toBe(2)
    expect(file.readUInt32LE(24)).toBe(48_000)
    expect(file.readUInt32LE(40)).toBe(12)
    expect(file).toHaveLength(56)
    expect([file.readInt16LE(48), file.readInt16LE(52)]).toEqual([32_767, -32_767])
  })
})

describe('speech model', () => {
  it('refuses a voice without words, and names the model when it is missing', async () => {
    vi.stubEnv('UNPLATFORM_MODELS_DIR', '/no/models/here')

    const { makeSpeech } = await import('../src/server/tools/lip-sync/run')

    await expect(makeSpeech({ samples: Buffer.alloc(400) })).rejects.toMatchObject({ status: 400 })

    await expect(makeSpeech({ samples: Buffer.alloc(64_001) })).rejects.toMatchObject({
      status: 400,
    })

    await expect(makeSpeech({ samples: Buffer.alloc(64_000) })).rejects.toMatchObject({
      models: [{ id: 'wav2arkit' }],
    })

    vi.unstubAllEnvs()
  })
})
