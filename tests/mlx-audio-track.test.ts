import { describe, expect, it } from 'vitest'

import { inputForSubmit } from '@/core/input-for-submit'
import { upaiModelOf } from '@/core/mlx/upai-model'
import { normalizeForPreset } from '@/core/normalize-input'
import { getPreset } from '@/core/presets'
import { mapVideoModel } from '@/core/presets/custom/video'
import type { VideoPreset } from '@/core/presets/video/types'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { inputIds } from '@/core/submit-state'
import { validateFrames } from '@/core/validation/video-rules'
import { trackHint } from '@/features/generator/frames/track-hint'
import { buildVideoBody } from '@/server/providers/custom/body'
import { buildRequestBody } from '@/server/providers/openrouter/body'

import { mlxModelFor } from './helpers/mlx-model'
import { input, upload } from './helpers/validation-fixtures'

function presetFor(base: string): VideoPreset {
  const { preset } = mapVideoModel({
    endpoint: { id: 'mlx', label: 'MLX', baseUrl: 'http://127.0.0.1:1' },
    model: upaiModelOf(mlxModelFor(base)),
    availability: { status: 'available', reason: null },
    maxUploadBytes: null,
  } as unknown as Parameters<typeof mapVideoModel>[0])

  return preset as VideoPreset
}

const LTX = presetFor('Lightricks/LTX-2.5')
const H3 = presetFor('MiniMaxAI/MiniMax-H3')
const WAN = getPreset('wan-3.0')

const UPLOADS = { face: upload('face', 'image'), voice: upload('voice', 'audio') }

const MEDIA = {
  face: { id: 'face', kind: 'image', url: 'data:image/png;base64,AA' },
  voice: { id: 'voice', kind: 'audio', url: 'upai-upload:abc' },
} as const

function framesInput(preset: VideoPreset, frames: GenerationInput['frames']): GenerationInput {
  return input({
    presetId: preset.id,
    tab: 'frames',
    resolution: preset.defaultResolution,
    frames,
  })
}

describe('audio track beside frames', () => {
  it('is offered only by a model that can use both at once', () => {
    expect(LTX.frames.audio).toBe(true)
    expect(H3.frames.audio).toBeUndefined()
    // OpenRouter drops references when a request has frames.
    expect(WAN.frames).not.toHaveProperty('audio')
    expect(WAN.references.audio).toBeGreaterThan(0)
  })

  it('makes LTX-2.5 clips up to 20 seconds', () => {
    expect(LTX.duration.max).toBe(20)
  })

  it.each([
    ['with a start frame', 'face'],
    ['alone', null],
  ])('is sent %s', (_name, start) => {
    const given = framesInput(LTX, { start, end: null, audio: 'voice' })

    const { notes, input: kept } = normalizeForPreset({
      input: given,
      preset: LTX,
      uploads: UPLOADS,
    })

    expect(notes.join()).not.toMatch(/audio/i)
    expect(inputIds(inputForSubmit(kept))).toContain('voice')
    expect(validateFrames({ input: kept, uploads: UPLOADS, preset: LTX }).errors).toEqual([])

    const body = buildVideoBody({ input: inputForSubmit(kept), preset: LTX, media: MEDIA })

    expect(body.input_references).toEqual([
      { type: 'audio_url', audio_url: { url: 'upai-upload:abc' } },
    ])

    expect(body.frame_images?.length ?? 0).toBe(start === null ? 0 : 1)
  })

  it('is dropped with a note for a model that would ignore it', () => {
    const given = framesInput(LTX, { start: 'face', end: null, audio: 'voice' })
    const moved = normalizeForPreset({ input: given, preset: WAN, uploads: UPLOADS })

    expect(moved.notes).toContain(`Audio track not supported by ${WAN.title}`)
    expect(moved.input.frames).toEqual({ start: 'face', end: null })

    const forced = { ...moved.input, frames: given.frames }

    expect(buildRequestBody({ input: forced, preset: WAN, media: MEDIA })).not.toHaveProperty(
      'input_references',
    )

    expect(validateFrames({ input: forced, uploads: UPLOADS, preset: WAN }).errors).toContain(
      'An audio track is not supported by this model',
    )
  })

  it('stays out of the references tab', () => {
    const given = { ...framesInput(LTX, { start: null, end: null, audio: 'voice' }) }

    expect(inputIds(inputForSubmit({ ...given, tab: 'references' }))).toEqual([])
  })

  it('names a missing file or a wrong one', () => {
    const missing = framesInput(LTX, { start: null, end: null, audio: 'gone' })
    const wrong = framesInput(LTX, { start: null, end: null, audio: 'face' })

    expect(validateFrames({ input: missing, uploads: UPLOADS, preset: LTX }).errors[0]).toContain(
      'Audio track is missing',
    )

    expect(validateFrames({ input: wrong, uploads: UPLOADS, preset: LTX }).errors).toContain(
      'Audio track must be an audio file',
    )
  })

  it('says what happens to a track that is not as long as the clip', () => {
    expect(trackHint(7.6, 8)).toBe('the clip follows it')
    expect(trackHint(42, 20)).toBe('only the first 20 s are used')
    expect(trackHint(3, 8)).toMatch(/^silent after/)
  })
})
