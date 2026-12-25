// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest'

import type * as Presets from '@/core/presets'
import { useGeneratorStore } from '@/features/generator/store/store'
import { ingestTarget } from '@/features/media-input/ingest-target'
import { routeUploads } from '@/features/media-input/route-files'

import { upload } from './helpers/validation-fixtures'

const model = vi.hoisted(() => {
  return { hasTrack: true }
})

vi.mock('@/core/presets', async (load) => {
  const real = await load<typeof Presets>()

  return {
    ...real,
    getPreset: (id: string) => {
      const preset = real.getPreset(id)

      return { ...preset, frames: { ...preset.frames, audio: model.hasTrack } }
    },
  }
})

beforeEach(() => {
  model.hasTrack = true
  useGeneratorStore.getState().reset()
  useGeneratorStore.setState({ tab: 'frames', frames: { start: null, end: null } })
})

describe('audio track in the draft', () => {
  it('gives the clip its length, within what the model makes', () => {
    const { setAudioTrack } = useGeneratorStore.getState()

    setAudioTrack(upload('voice', 'audio', { durationSec: 7.4 }))
    expect(useGeneratorStore.getState()).toMatchObject({ duration: 8, frames: { audio: 'voice' } })

    setAudioTrack(upload('song', 'audio', { durationSec: 200 }))
    expect(useGeneratorStore.getState().duration).toBe(30)

    setAudioTrack(null)
    expect(useGeneratorStore.getState().frames.audio).toBeNull()
  })

  it('takes a dropped audio file and image together, and survives a removed start frame', () => {
    expect(ingestTarget().kinds).toEqual(['image', 'audio'])
    routeUploads([upload('voice', 'audio'), upload('face', 'image')])

    expect(useGeneratorStore.getState().frames).toMatchObject({ start: 'face', audio: 'voice' })

    useGeneratorStore.getState().setFrame('start', null)
    expect(useGeneratorStore.getState().frames.audio).toBe('voice')
  })

  it('is not taken by a model without a track', () => {
    model.hasTrack = false

    expect(ingestTarget().kinds).toEqual(['image'])
    routeUploads([upload('voice', 'audio')])
    expect(useGeneratorStore.getState().frames.audio ?? null).toBeNull()
  })
})
