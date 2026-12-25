import { map, range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { giveRestToLast, SoundJoiner } from '@/core/editor/sound-joiner'
import { placeParts } from '@/core/editor/split-edits'
import { clipEndFrame } from '@/core/editor/timeline-math'
import { EditorProjectSchema } from '@/core/editor/types'

import { soundOf, spectrumOf } from '../src/server/tools/split-sound/fourier.mjs'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const PARTS = ['Voice', 'Music', 'Effects'].map((label) => {
  return { label, sourceRef: `uploads/${label}`, startSec: 0, durationSec: 2 }
})

function names() {
  let count = 0

  return () => {
    count += 1

    return `new-${count}`
  }
}

describe('joining stretches', () => {
  it('gives back the sound it was cut from', () => {
    const sound = Float32Array.from({ length: 100 }, (_, at) => {
      return Math.sin(at / 5)
    })

    const joiner = new SoundJoiner({ channels: 1, overlap: 10 })

    const joined = range(3).flatMap((run) => {
      const [done = new Float32Array(0)] = joiner.add(
        sound.slice(run * 30, run * 30 + 40),
        run === 2,
      )

      return [...done]
    })

    expect(joined).toHaveLength(100)

    for (const [at, value] of joined.entries()) {
      expect(value).toBeCloseTo(sound[at] ?? 0, 5)
    }
  })

  it('leaves nothing out: all parts together are the original', () => {
    const original = Float32Array.from([1, 0.5, -0.25])
    const parts = Float32Array.from([0.4, 0.1, 0, 0.3, 0.3, -0.2, 9, 9, 9])

    giveRestToLast(parts, original)

    for (const at of range(3)) {
      const sum = (parts[at] ?? 0) + (parts[3 + at] ?? 0) + (parts[6 + at] ?? 0)

      expect(sum).toBeCloseTo(original[at] ?? 0)
    }
  })
})

describe('spectrum', () => {
  it('turns back into the same sound', () => {
    const sound = Float32Array.from({ length: 5120 }, (_, at) => {
      return Math.sin(at / 7) * 0.5
    })

    const back = soundOf(spectrumOf(sound), sound.length)

    const largest = sound.reduce((most, value, at) => {
      return Math.max(most, Math.abs(value - (back[at] ?? 0)))
    }, 0)

    expect(largest).toBeLessThan(1e-6)
  })
})

describe('placing parts', () => {
  it('silences the video and puts every part on a track of its own', () => {
    const video = clip({ hasAudio: true, volume: 0.5, speed: 2, sourceInSec: 4, fadeInFrames: 6 })
    const song = clip({ id: 'song', trackId: 'A1', kind: 'audio' })

    const next = placeParts({
      project: project([video, song]),
      clipId: 'one',
      parts: PARTS,
      newId: names(),
    })

    const sounds = next?.clips.slice(2) ?? []

    expect(next?.clips[0]).toMatchObject({ id: 'one', hasAudio: false })
    expect(map(sounds, 'trackId')).toEqual(['A2', 'A3', 'A4'])

    for (const sound of sounds) {
      expect(sound).toMatchObject({ volume: 0.5, speed: 2, sourceInSec: 0, fadeInFrames: 6 })
      expect(clipEndFrame(sound)).toBe(clipEndFrame(video))
    }

    expect(EditorProjectSchema.safeParse(next).success).toBe(true)
  })

  it('takes the place of a sound clip', () => {
    const song = clip({ trackId: 'A1', kind: 'audio', hasAudio: true })

    const next = placeParts({
      project: project([song]),
      clipId: 'one',
      parts: PARTS,
      newId: names(),
    })

    expect(map(next?.clips, 'trackId')).toEqual(['A1', 'A2', 'A3'])
  })

  it('changes nothing when there is no room', () => {
    const sounds = range(1, 9).map((track) => {
      return clip({ id: `s${track}`, trackId: `A${track}`, kind: 'audio', hasAudio: true })
    })

    const base = project([])

    const tracks = range(1, 9).map((track) => {
      return { id: `A${track}`, kind: 'audio' as const, isMuted: false, isSolo: false, volume: 1 }
    })

    const full = { ...base, tracks, clips: sounds }

    expect(placeParts({ project: full, clipId: 's1', parts: PARTS, newId: names() })).toBeNull()
  })
})
