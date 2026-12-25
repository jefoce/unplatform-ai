import { difference, keyBy, mapValues } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { EFFECT_IDS } from '@/core/editor/effects'
import { buildExportPlan } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { clipGainAt, gainExpression, lineGainAt } from '@/core/editor/gain'
import { clipGrade, gradeColor, gradeCube, isGradeNeutral, LOOK_IDS } from '@/core/editor/looks'
import { clipPicture, contentLayout } from '@/core/editor/picture'
import { trackGain } from '@/core/editor/timeline-math'
import { incomingPose, REST_POSE, TRANSITION_IDS } from '@/core/editor/transitions'
import { CLIP_FITS, NO_ADJUST } from '@/core/editor/types'
import { addVolumePoint, duckClip, moveVolumePoint } from '@/core/editor/volume-edits'

import { FFMPEG_EDITOR_FILTERS } from './helpers/editor-filters'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'
import { evaluate } from './helpers/ffmpeg-expression'

const POINTS = [
  { frame: 12, gain: 1 },
  { frame: 24, gain: 0.5 },
]

const ALL_EFFECTS = EFFECT_IDS.map((id) => {
  return { id, amount: 60 }
})

describe('volume line', () => {
  it('is flat outside its points and straight between them', () => {
    expect(lineGainAt([], 5)).toBe(1)
    expect(lineGainAt(POINTS, 0)).toBe(1)
    expect(lineGainAt(POINTS, 18)).toBe(0.75)
    expect(lineGainAt(POINTS, 40)).toBe(0.5)
  })

  it('writes the same line for ffmpeg', () => {
    expect(gainExpression([], 24)).toBeNull()

    const text = gainExpression(POINTS, 24) ?? ''

    for (const frame of [0, 12, 14, 18, 22, 24, 40]) {
      expect(evaluate(text, frame / 24)).toBeCloseTo(lineGainAt(POINTS, frame), 4)
    }
  })

  it('multiplies clip volume, points and fades', () => {
    const entry = clip({ volume: 0.5, volumePoints: POINTS })
    const fades = { inFrames: 0, outFrames: 24 }

    expect(clipGainAt({ clip: entry, fades, frame: 36 })).toBeCloseTo(0.5 * 0.5 * 0.5)
  })

  it('adds a point without changing the sound and keeps the order while moving', () => {
    const added = addVolumePoint(clip({ volumePoints: POINTS }), 18)

    expect(added.volumePoints[1]).toEqual({ frame: 18, gain: 0.75 })

    expect(moveVolumePoint(added, { index: 1, frame: 99, gain: 9 }).volumePoints[1]).toEqual({
      frame: 23,
      gain: 2,
    })
  })

  it('ducks under sound on another track', () => {
    const music = clip({ id: 'm', kind: 'audio', trackId: 'A1', durationFrames: 240 })
    const voice = clip({ id: 'v', kind: 'audio', trackId: 'A2', startFrame: 96 })
    const line = duckClip(project([music, voice]), 'm').clips[0]?.volumePoints ?? []

    expect(lineGainAt(line, 50)).toBe(1)
    expect(lineGainAt(line, 120)).toBe(0.25)
    expect(lineGainAt(line, 200)).toBe(1)
  })
})

describe('mixer', () => {
  it('lets solo silence the other tracks, and mute win over solo', () => {
    const base = project([])
    const [first, second] = base.tracks

    if (!first || !second) {
      throw new Error('tracks missing')
    }

    const solo = { ...second, isSolo: true, volume: 0.8 }
    const mixed = { ...base, tracks: [first, solo] }

    expect(trackGain(mixed, first)).toBe(0)
    expect(trackGain(mixed, solo)).toBe(0.8)
    expect(trackGain(mixed, { ...solo, isMuted: true })).toBe(0)
  })
})

describe('looks', () => {
  const neutral = { look: 'none', lookAmount: 100, adjust: NO_ADJUST } as const

  it('leaves colors alone without a look', () => {
    expect(isGradeNeutral(neutral)).toBe(true)

    for (const [index, value] of gradeColor(clipGrade(neutral), [0.2, 0.5, 0.9]).entries()) {
      expect(value).toBeCloseTo([0.2, 0.5, 0.9][index] ?? 0)
    }
  })

  it('stays in range for every look and turns noir gray', () => {
    for (const look of LOOK_IDS) {
      const color = gradeColor(clipGrade({ ...neutral, look }), [1, 0, 0.5])

      expect(Math.min(...color)).toBeGreaterThanOrEqual(0)
      expect(Math.max(...color)).toBeLessThanOrEqual(1)
    }

    const [r, g, b] = gradeColor(clipGrade({ ...neutral, look: 'noir' }), [0.9, 0.3, 0.1])

    expect(r).toBeCloseTo(g)
    expect(g).toBeCloseTo(b)
  })

  it('writes a full color table', () => {
    const lines = gradeCube(clipGrade({ ...neutral, look: 'warm' }))
      .trim()
      .split('\n')

    expect(lines[0]).toBe('LUT_3D_SIZE 33')
    expect(lines).toHaveLength(33 ** 3 + 1)
  })
})

describe('picture', () => {
  it('ends every transition at rest', () => {
    for (const kind of TRANSITION_IDS) {
      const pose = incomingPose(kind, 1)

      expect(pose.alpha).toBe(REST_POSE.alpha)
      expect(pose.dx).toBeCloseTo(0)
      expect(pose.scale).toBeCloseTo(1)
      expect(pose.rotation).toBeCloseTo(0)
      expect(pose.flash).toBeCloseTo(0)
    }
  })

  it('combines opacity and fades', () => {
    const entry = clip({ opacity: 50, fadeInFrames: 24 })

    expect(clipPicture(project([entry]), { clip: entry, frame: 12 }).alpha).toBeCloseTo(0.25)
  })

  it('fits with bars or fills with a crop', () => {
    const sizes = { canvas: { width: 1920, height: 1080 }, source: { width: 1080, height: 1920 } }

    expect(contentLayout(clip({}), sizes).size.width).toBeCloseTo(607.5)
    expect(contentLayout(clip({ fit: 'fill' }), sizes).crop.height).toBeCloseTo(0.316, 2)
  })
})

describe('export filters', () => {
  it('needs nothing outside the ffmpeg profile, whatever the clip uses', () => {
    const clips = TRANSITION_IDS.map((transition, index) => {
      return clip({
        id: transition,
        startFrame: index * 36,
        transition,
        fit: CLIP_FITS[index % CLIP_FITS.length],
        opacity: 80,
        fadeInFrames: 6,
        speed: 0.4,
        hasAudio: true,
        volume: 1.5,
        volumePoints: POINTS,
        effects: ALL_EFFECTS,
        motion: [
          { frame: 0, x: 0, y: 0, zoom: 1, turn: 0 },
          { frame: 30, x: 0.1, y: 0, zoom: 1.5, turn: 20 },
        ],
      })
    })

    const base = {
      path: '/in/file',
      hasAudio: true,
      isMono: true,
      size: { width: 1920, height: 1080 },
      matrix: 'auto',
    }

    for (const [format, hasAlpha] of [
      ['mp4', false],
      ['gif', true],
    ] as const) {
      const plan = buildExportPlan({
        project: project(clips),
        settings: { ...DEFAULT_EXPORT, format },
        sources: mapValues(keyBy(clips, 'id'), () => {
          return { ...base, hasAlpha }
        }),
        cubes: { dip: '/tmp/1.cube' },
        grades: {},
        masks: {},
        outPath: '/out',
        dir: '/tmp/job',
      })

      expect(difference(plan.filters, FFMPEG_EDITOR_FILTERS)).toEqual([])
    }
  })
})
