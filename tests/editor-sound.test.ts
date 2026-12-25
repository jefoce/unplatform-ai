import { map, range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { moveGroup, pasteClips } from '@/core/editor/group-edits'
import { EDITOR_CLIPS_MAX } from '@/core/editor/limits'
import { beatFrames } from '@/core/editor/snapping'
import { findBeats, findPauses } from '@/core/editor/sound-analysis'
import { detachAudio, removePauses } from '@/core/editor/sound-edits'
import { projectFrames } from '@/core/editor/timeline-math'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const RATE = 8000

/** Even noise without a random source, so every run hears the same. */
function hiss(at: number): number {
  return ((Math.sin(at * 12.9898) * 43758.5453) % 1) * 0.5
}

/** Kick on every beat, a quieter hat between, over a soft chord. */
function song(bpm: number, seconds: number): Float32Array {
  const beat = 60 / bpm

  return Float32Array.from({ length: seconds * RATE }, (_, at) => {
    const time = at / RATE
    const kick = Math.exp(-(time % beat) * 25) * Math.sin(2 * Math.PI * 60 * time) * 0.8
    const hat = Math.exp(-((time + beat / 2) % beat) * 60) * hiss(at) * 0.3

    return kick + hat + Math.sin(2 * Math.PI * 330 * time) * 0.05
  })
}

/** Words of noise with silence at known places. */
function speech(quiet: [from: number, to: number][], seconds: number): Float32Array {
  return Float32Array.from({ length: seconds * RATE }, (_, at) => {
    const time = at / RATE

    const isQuiet = quiet.some(([from, to]) => {
      return time >= from && time < to
    })

    const syllable = 0.6 + 0.4 * Math.sin(2 * Math.PI * 4 * time)

    return hiss(at) * (isQuiet ? 0.002 : syllable)
  })
}

let count = 0

function newId(): string {
  count += 1

  return `n${count}`
}

describe('beats', () => {
  it('finds the tempo and the place of every beat', () => {
    for (const bpm of [84, 100, 120, 128, 150]) {
      const beats = findBeats({ samples: song(bpm, 20), rate: RATE })
      const period = 60 / bpm

      const errors = beats.map((time) => {
        return Math.abs(time - Math.round(time / period) * period)
      })

      expect(Math.abs(beats.length - 20 / period)).toBeLessThanOrEqual(2)
      expect(Math.max(...errors)).toBeLessThan(0.035)
    }
  })

  it('hears none in speech, silence or a very short sound', () => {
    const talk = speech(
      [
        [1.3, 1.6],
        [3.9, 4.8],
        [7.1, 7.5],
      ],
      12,
    )

    expect(
      findBeats({
        samples: talk.map((value, at) => {
          return value * hiss(at >> 9)
        }),
        rate: RATE,
      }),
    ).toEqual([])

    expect(findBeats({ samples: new Float32Array(RATE * 10), rate: RATE })).toEqual([])
    expect(findBeats({ samples: song(120, 1), rate: RATE })).toEqual([])
  })

  it('follows trim and speed of the clip', () => {
    const entry = clip({ startFrame: 24, sourceInSec: 1, speed: 2, beats: [0.5, 1, 2, 3, 9] })

    expect(beatFrames(entry, 24)).toEqual([24, 36, 48])
  })
})

describe('pauses', () => {
  const quiet: [number, number][] = [
    [0, 1],
    [3, 3.3],
    [5, 6.5],
    [9, 10],
  ]

  it('finds long quiet parts and keeps a margin around words', () => {
    const pauses = findPauses({ samples: speech(quiet, 10), rate: RATE })

    expect(pauses).toHaveLength(3)
    expect(pauses[0]?.fromSec).toBe(0)
    expect(pauses[0]?.toSec).toBeCloseTo(0.88, 1)
    expect(pauses[1]?.fromSec).toBeCloseTo(5.12, 1)
    expect(pauses[1]?.toSec).toBeCloseTo(6.38, 1)
    expect(pauses[2]?.toSec).toBeCloseTo(10, 1)
  })

  it('leaves silence alone, there is nothing to keep', () => {
    expect(findPauses({ samples: new Float32Array(RATE * 5), rate: RATE })).toEqual([])
  })

  const pauses = [
    { fromSec: 2, toSec: 3 },
    { fromSec: 5, toSec: 7 },
  ]

  it('cuts them out and pulls the track together', () => {
    const talk = clip({ durationFrames: 240, fadeInFrames: 6, fadeOutFrames: 6, look: 'noir' })
    const entry = project([talk, clip({ id: 'next', startFrame: 240 })])
    const result = removePauses({ project: entry, clipId: 'one', pauses, newId })

    const parts = result.project.clips.filter((part) => {
      return part.look === 'noir'
    })

    expect(result).toMatchObject({ removed: 2, removedFrames: 72, skipped: 0 })
    expect(map(parts, 'startFrame')).toEqual([0, 48, 96])
    expect(map(parts, 'sourceInSec')).toEqual([0, 3, 7])

    expect(
      parts.map((part) => {
        return [part.fadeInFrames, part.fadeOutFrames]
      }),
    ).toEqual([
      [6, 0],
      [0, 0],
      [0, 6],
    ])

    expect(
      result.project.clips.find((part) => {
        return part.id === 'next'
      })?.startFrame,
    ).toBe(168)

    expect(projectFrames(result.project)).toBe(projectFrames(entry) - 72)
  })

  it('takes the longest ones when the project is nearly full', () => {
    const others = range(EDITOR_CLIPS_MAX - 2).map((index) => {
      return clip({ id: `o${index}`, trackId: 'V2', startFrame: index * 48 })
    })

    const entry = project([clip({ durationFrames: 240 }), ...others])
    const result = removePauses({ project: entry, clipId: 'one', pauses, newId })

    expect(result).toMatchObject({ removed: 1, removedFrames: 48, skipped: 1 })
    expect(result.project.clips).toHaveLength(EDITOR_CLIPS_MAX)
  })
})

describe('detached audio', () => {
  it('moves the sound to a free audio track at the same time', () => {
    const busy = clip({ id: 'song', kind: 'audio', trackId: 'A1' })
    const video = clip({ hasAudio: true, volume: 0.5, sourceInSec: 4, look: 'noir' })
    const next = detachAudio({ project: project([video, busy]), clipId: 'one', newId })
    const sound = next?.clips.at(-1)

    expect(next?.clips[0]?.hasAudio).toBe(false)
    expect(sound).toMatchObject({ kind: 'audio', trackId: 'A2', volume: 0.5, sourceInSec: 4 })
    expect(sound?.look).toBe('none')
  })

  it('adds a track when all are busy, and refuses a clip without sound', () => {
    const busy = ['A1', 'A2'].map((trackId) => {
      return clip({ id: trackId, kind: 'audio', trackId })
    })

    const full = project([clip({ hasAudio: true }), ...busy])

    expect(detachAudio({ project: full, clipId: 'one', newId })?.tracks).toHaveLength(5)
    expect(detachAudio({ project: project([clip({})]), clipId: 'one', newId })).toBeNull()
  })
})

describe('several clips at once', () => {
  const entry = project([
    clip({ id: 'a' }),
    clip({ id: 'b', startFrame: 60 }),
    clip({ id: 'c', trackId: 'V2', startFrame: 30 }),
    clip({ id: 'wall', startFrame: 200 }),
  ])

  const starts = (ids: string[], frames: number) => {
    return map(moveGroup({ project: entry, ids, frames }).clips, 'startFrame')
  }

  it('move together and stop at what is in the way', () => {
    expect(starts(['a', 'b', 'c'], 20)).toEqual([20, 80, 50, 200])
    expect(starts(['a', 'b', 'c'], 100)).toEqual([92, 152, 122, 200])
    expect(starts(['b', 'c'], -100)).toEqual([0, 48, 18, 200])
  })

  it('paste at the playhead or at the next place where all fit', () => {
    const clips = entry.clips.slice(0, 2)
    const near = pasteClips({ project: entry, clips, frame: 10, newId })
    const far = pasteClips({ project: entry, clips, frame: 400, newId })

    expect(map(near.project.clips.slice(4), 'startFrame')).toEqual([248, 308])
    expect(map(far.project.clips.slice(4), 'startFrame')).toEqual([400, 460])
    expect(new Set(map(near.project.clips, 'id')).size).toBe(6)
  })
})

function missedBeats(truth: number[], found: number[]): number[] {
  return truth.filter((beat) => {
    return !found.some((entry) => {
      return Math.abs(entry - beat) < 0.04
    })
  })
}

describe('beats of real music', () => {
  const RATE = 8000

  /** A kick on every beat and a soft hit between them. `wander` moves the tempo. */
  function song(bpm: number, wander: number) {
    const samples = new Float32Array(RATE * 40)
    const truth: number[] = []
    let at = 0.3

    while (at < 39) {
      const gap = (60 / bpm) * (1 + wander * Math.sin(at / 4))
      const start = Math.round(at * RATE)
      const between = Math.round((at + gap / 2) * RATE)

      truth.push(at)

      for (let step = 0; step < 1600; step += 1) {
        const kick = Math.sin((2 * Math.PI * 60 * step) / RATE) * Math.exp(-step / 500)
        const hat = Math.sin(step * 2.3) * Math.exp(-step / 80) * 0.15

        samples[start + step] = (samples[start + step] ?? 0) + kick * 0.8
        samples[between + step] = (samples[between + step] ?? 0) + hat
      }

      at += gap
    }

    return { samples, truth }
  }

  it.each([
    [123, 0],
    [97.3, 0],
    [120, 0.04],
  ])('hits every beat at %d BPM, also when the tempo wanders by %d', (bpm, wander) => {
    const { samples, truth } = song(bpm, wander)
    const beats = findBeats({ samples, rate: RATE })

    expect(missedBeats(truth, beats)).toEqual([])
    expect(beats.length - truth.length).toBeLessThanOrEqual(2)
  })
})
