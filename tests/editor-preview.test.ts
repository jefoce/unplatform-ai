import { keyBy, map, mapValues } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import { PREVIEW_ARGS } from '@/core/editor/export-formats'
import { buildExportPlan, type FrameSpan } from '@/core/editor/export-plan'
import { DEFAULT_EXPORT } from '@/core/editor/export-settings'
import { EDITOR_TRACKS_MAX } from '@/core/editor/limits'
import { pieceClip, previewPieces, previewSize } from '@/core/editor/preview-pieces'
import { swapSource } from '@/core/editor/source-edits'
import { editCue } from '@/core/editor/title-cues'
import { NEW_TITLE } from '@/core/editor/title-schema'
import { addTrack, canRemoveTrack, removeTrack, tracksOf } from '@/core/editor/track-edits'
import { outgoingPose, REST_POSE, TRANSITION_IDS } from '@/core/editor/transitions'
import { type EditorProject } from '@/core/editor/types'
import { videosNear } from '@/features/editor/preview/playables'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const SOURCE = {
  path: '/in/file',
  hasAudio: true,
  isMono: false,
  size: { width: 1920, height: 1080 },
  matrix: 'auto',
  hasAlpha: false,
}

function spanArgs(entry: EditorProject, span: FrameSpan): string {
  const plan = buildExportPlan({
    project: entry,
    settings: DEFAULT_EXPORT,
    sources: mapValues(keyBy(entry.clips, 'id'), () => {
      return SOURCE
    }),
    cubes: {},
    grades: {},
    masks: {},
    outPath: '/out',
    dir: '/tmp/job',
    span,
    pictureArgs: PREVIEW_ARGS,
  })

  return plan.args.join(' ')
}

describe('preview pieces', () => {
  const long = clip({ durationFrames: 240 })

  it('cuts the timeline into parts of four seconds with a lead-in', () => {
    const pieces = previewPieces(project([long]), 'performance')

    expect(
      pieces.map((piece) => {
        return [piece.fromFrame, piece.toFrame, piece.leadFrames]
      }),
    ).toEqual([
      [0, 96, 0],
      [96, 192, 12],
      [192, 240, 12],
    ])
  })

  it('keeps a piece when only the sound changes and drops it when the picture does', () => {
    const [before] = previewPieces(project([long]), 'performance')
    const [louder] = previewPieces(project([{ ...long, volume: 0.2 }]), 'performance')
    const [graded] = previewPieces(project([{ ...long, look: 'noir' }]), 'performance')
    const [sharper] = previewPieces(project([long]), 'quality')

    expect(louder?.key).toBe(before?.key)
    expect(graded?.key).not.toBe(before?.key)
    expect(sharper?.key).not.toBe(before?.key)
  })

  it('keeps the pieces that an edit does not touch', () => {
    const later = clip({ id: 'two', startFrame: 240, durationFrames: 96 })
    const before = previewPieces(project([long, later]), 'performance')
    const after = previewPieces(project([long, { ...later, opacity: 50 }]), 'performance')

    expect(after[0]?.key).toBe(before[0]?.key)
    expect(after[1]?.key).toBe(before[1]?.key)
    expect(after[3]?.key).not.toBe(before[3]?.key)
  })

  it('has nothing to prepare for sound alone', () => {
    const music = clip({ kind: 'audio', trackId: 'A1' })

    expect(previewPieces(project([music]), 'performance')).toEqual([])
  })

  it('never enlarges a small canvas', () => {
    expect(previewSize({ width: 1080, height: 1920 }, 'performance')).toEqual({
      width: 540,
      height: 960,
    })

    expect(previewSize({ width: 640, height: 360 }, 'quality')).toEqual({ width: 640, height: 360 })
  })
})

describe('part of a render', () => {
  it('starts inside the clip and keeps its times', () => {
    const args = spanArgs(project([clip({ durationFrames: 240, sourceInSec: 10, speed: 2 })]), {
      fromFrame: 48,
      toFrame: 96,
    })

    // Two timeline seconds at double speed are four source seconds, less one second of lead.
    expect(args).toContain('-ss 13')
    expect(args).toContain('fps=24:start_time=2')
    expect(args).toContain('setpts=round(PTS-2/TB)[done]')
    expect(args).not.toContain('aac')
  })

  it('leaves out clips that it does not touch', () => {
    const entry = project([clip({}), clip({ id: 'two', startFrame: 200 })])

    expect(spanArgs(entry, { fromFrame: 0, toFrame: 48 }).split(' -i ')).toHaveLength(2)
  })
})

describe('videos to keep loaded', () => {
  const entry = project([clip({ durationFrames: 240 })])
  const [piece] = previewPieces(entry, 'performance')

  const finished = [
    pieceClip(piece ?? { key: '', fromFrame: 0, toFrame: 0, leadFrames: 0 }, {
      id: 'memory',
      fps: 24,
      size: { width: 960, height: 540 },
    }),
  ]

  const idsAt = (timeSec: number, isPlaying: boolean) => {
    return videosNear({ project: entry, timeSec, finished, isPlaying }).map((video) => {
      return video.id
    })
  }

  it('plays only the finished piece, and loads the clip before the piece ends', () => {
    expect(idsAt(0, true)).toEqual(['memory'])
    expect(idsAt(1, true)).toEqual(['memory', 'one'])
  })

  it('keeps the clip loaded while resting, so an edit shows at once', () => {
    expect(idsAt(0, false)).toEqual(['memory', 'one'])
  })
})

describe('transitions of both clips', () => {
  it('start with the outgoing clip at rest', () => {
    for (const kind of TRANSITION_IDS) {
      if (kind === 'glitch') {
        continue
      }

      const pose = outgoingPose(kind, 0)

      for (const [name, value] of Object.entries(REST_POSE)) {
        if (name !== 'isWarm') {
          expect(Math.abs(Number(pose[name as keyof typeof pose]) - Number(value))).toBeLessThan(
            1e-9,
          )
        }
      }
    }
  })
})

describe('tracks', () => {
  it('adds tracks up to the limit and removes only empty ones', () => {
    let entry = project([clip({})])

    for (let count = 0; count < 12; count += 1) {
      entry = addTrack(entry, 'video')
    }

    expect(tracksOf(entry, 'video')).toHaveLength(EDITOR_TRACKS_MAX)
    expect(tracksOf(entry, 'audio')).toHaveLength(2)

    const removable = tracksOf(entry, 'video').filter((track) => {
      return canRemoveTrack(entry, track)
    })

    expect(map(removable, 'id')).not.toContain('V1')
    expect(removable).toHaveLength(EDITOR_TRACKS_MAX - 1)
    expect(tracksOf(removeTrack(entry, 'V2'), 'video')).toHaveLength(EDITOR_TRACKS_MAX - 1)
  })
})

describe('tool results', () => {
  const info = {
    durationSec: 1.9,
    width: 3840,
    height: 2160,
    hasAudio: false,
    peaks: [],
    output: null,
  }

  const swap = (entry: EditorProject, fromRef: string) => {
    return swapSource({ project: entry, clipId: 'one', fromRef, toRef: 'uploads/b', info })
  }

  it('replace the source and keep the edit', () => {
    const entry = project([clip({ look: 'noir', startFrame: 12 })])
    const [next] = swap(entry, 'uploads/a').clips

    expect(next).toMatchObject({ sourceRef: 'uploads/b', look: 'noir', startFrame: 12 })
    expect(next?.sourceSize).toEqual({ width: 3840, height: 2160 })
    // The result is a little shorter than the clip, so the clip gives way.
    expect(next?.durationFrames).toBe(45)
  })

  it('leave a clip alone that shows another file by now', () => {
    const entry = project([clip({})])

    expect(swap(entry, 'uploads/old')).toBe(entry)
  })
})

describe('pieces under long captions', () => {
  const cues = Array.from({ length: 60 }, (_, index) => {
    return {
      frame: index * 48,
      endFrame: index * 48 + 40,
      words: [{ text: `word ${index}`, frame: index * 48 }],
    }
  })

  const captions = clip({
    kind: 'title',
    durationFrames: 60 * 48,
    title: { ...NEW_TITLE, cues },
  })

  it('renders only the piece of an edited caption again', () => {
    const title = editCue({ ...NEW_TITLE, cues }, { index: 30, text: 'new' })
    const before = previewPieces(project([captions]), 'performance')
    const after = previewPieces(project([{ ...captions, title }]), 'performance')

    const changed = after.filter((piece, index) => {
      return piece.key !== before[index]?.key
    })

    expect(after.length).toBeGreaterThan(20)
    expect(changed.length).toBeLessThanOrEqual(2)
    expect(changed[0]?.fromFrame).toBeLessThanOrEqual(30 * 48)
  })
})
