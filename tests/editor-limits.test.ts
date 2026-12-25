import { beforeEach, describe, expect, it, vi } from 'vitest'

import { EditorPreviewBodySchema, SentProjectSchema } from '@/core/editor/api'
import { FORMAT_NEEDS, listedNames } from '@/core/editor/export-abilities'
import {
  EDITOR_PROJECT_MAX_SEC,
  EDITOR_TITLE_FRAMES_MAX,
  EDITOR_TITLE_PICTURES_MAX,
} from '@/core/editor/limits'
import { growthProblem } from '@/core/editor/project-problem'
import { TitleListsSchema } from '@/core/editor/title-lists'
import { useEditorStore } from '@/features/editor/editor-store'
import { editorBodyError } from '@/server/editor/body-error'

import { FFMPEG_EDITOR_ENCODERS, FFMPEG_EDITOR_MUXERS } from './helpers/editor-filters'
import { editorClip as clip, editorProject as project } from './helpers/editor-project'

const toast = vi.hoisted(() => {
  return { error: vi.fn() }
})

vi.mock('sonner', () => {
  return { toast }
})

const FPS = 24
const LAST_FRAME = EDITOR_PROJECT_MAX_SEC * FPS

function nameOf(index: number): string {
  return index.toString(16).padStart(40, '0')
}

function names(count: number): string[] {
  return Array.from({ length: count }, (_, index) => {
    return nameOf(index)
  })
}

describe('projects the server takes', () => {
  it.each([
    ['two clips with one id', [clip({}), clip({ startFrame: 48 })]],
    ['a clip with an endless id', [clip({ id: 'x'.repeat(101) })]],
    ['a clip without a track', [clip({ trackId: 'V9' })]],
    ['sound on a video track', [clip({ kind: 'audio' })]],
    ['a clip past the end', [clip({ startFrame: LAST_FRAME - 47 })]],
  ])('refuses %s', (_, clips) => {
    expect(SentProjectSchema.safeParse(project(clips)).success).toBe(false)
  })

  it('takes a clip that ends exactly at the limit', () => {
    const entry = project([clip({ startFrame: LAST_FRAME - 48 })])

    expect(SentProjectSchema.safeParse(entry).success).toBe(true)
  })
})

describe('a refused request', () => {
  it('tells the reason in words a person can use', async () => {
    const parsed = SentProjectSchema.safeParse(project([clip({ startFrame: LAST_FRAME })]))

    if (parsed.success) {
      throw new Error('The project should be refused')
    }

    expect(await editorBodyError(parsed.error).json()).toMatchObject({
      error: 'A project can be 60 minutes long',
    })
  })
})

describe('preview requests', () => {
  const body = { project: project([clip({ durationFrames: 480 })]), mode: 'quality', titles: [] }

  it.each([
    ['a normal piece', 84, 192, true],
    ['an empty one', 96, 96, false],
    ['one that runs backwards', 96, 10, false],
    ['the whole timeline', 0, 480, false],
    ['one past the end', 420, 500, false],
  ])('answers %s correctly', (_, fromFrame, toFrame, isTaken) => {
    const parsed = EditorPreviewBodySchema.safeParse({ ...body, fromFrame, toFrame })

    expect(parsed.success).toBe(isTaken)
  })
})

function isFine(lists: unknown): boolean {
  return TitleListsSchema.safeParse(lists).success
}

describe('title lists', () => {
  const list = { clipId: 'a', fromFrame: 0, names: names(2), runs: [{ at: 1, frames: 5 }] }

  it('refuses lists that contradict themselves', () => {
    expect(isFine([list])).toBe(true)
    expect(isFine([list, list])).toBe(false)
    expect(isFine([{ ...list, runs: [{ at: 2, frames: 5 }] }])).toBe(false)
  })

  it('counts pictures and frames over all titles', () => {
    const half = names(EDITOR_TITLE_PICTURES_MAX / 2)
    const long = [{ at: 0, frames: EDITOR_TITLE_FRAMES_MAX / 2 }]

    const full = ['a', 'b'].map((clipId) => {
      return { clipId, fromFrame: 0, names: half, runs: long }
    })

    expect(isFine(full)).toBe(true)
    expect(isFine([...full, { ...list, clipId: 'c' }])).toBe(false)
  })

  it('does not count the frames of a title that stands still', () => {
    const still = {
      ...list,
      names: names(1),
      runs: [{ at: 0, frames: EDITOR_TITLE_FRAMES_MAX * 2 }],
    }

    expect(isFine([still])).toBe(true)
  })
})

describe('editing at the limit', () => {
  beforeEach(() => {
    toast.error.mockReset()
    useEditorStore.getState().load(project([clip({})]))
  })

  it('refuses a step that makes the project too long, and says why', () => {
    const before = useEditorStore.getState().project

    useEditorStore.getState().edit(() => {
      return project([clip({ startFrame: LAST_FRAME })])
    })

    expect(useEditorStore.getState().project).toBe(before)
    expect(useEditorStore.getState().past).toEqual([])
    expect(toast.error).toHaveBeenCalledWith('A project can be 60 minutes long')
  })

  it('stops a drag at the last place that fits', () => {
    const { drag, commit } = useEditorStore.getState()

    for (const startFrame of [LAST_FRAME - 48, LAST_FRAME]) {
      drag(() => {
        return project([clip({ startFrame })])
      })
    }

    commit()
    expect(useEditorStore.getState().project?.clips[0]?.startFrame).toBe(LAST_FRAME - 48)
  })

  it('lets a project that is too long already get shorter, but never longer', () => {
    const { load, edit } = useEditorStore.getState()

    const move = (startFrame: number): number | undefined => {
      edit(() => {
        return project([clip({ startFrame })])
      })

      return useEditorStore.getState().project?.clips[0]?.startFrame
    }

    load(project([clip({ startFrame: LAST_FRAME * 2 })]))

    expect(move(LAST_FRAME * 2 + 1)).toBe(LAST_FRAME * 2)
    expect(move(LAST_FRAME)).toBe(LAST_FRAME)
    expect(move(LAST_FRAME + 1)).toBe(LAST_FRAME)
    expect(move(0)).toBe(0)
    expect(move(LAST_FRAME)).toBe(0)
  })

  it('watches every limit on its own', () => {
    const long = project([clip({ startFrame: LAST_FRAME })])
    const longer = project([clip({ startFrame: LAST_FRAME - 1, sourceRef: 'x'.repeat(9e6) })])

    expect(growthProblem(long, longer)).toContain('too much text')
    expect(growthProblem(longer, { ...longer, name: `${longer.name}!` })).toContain('too much text')
    expect(growthProblem(longer, { ...longer, clips: [] })).toBeNull()
  })
})

describe('formats of the ffmpeg that ships with the app', () => {
  it.each(Object.entries(FORMAT_NEEDS))('can write %s', (_, { encoders, muxer }) => {
    expect(FFMPEG_EDITOR_ENCODERS).toEqual(expect.arrayContaining([...encoders]))
    expect(FFMPEG_EDITOR_MUXERS).toContain(muxer)
  })

  it('reads the lists ffmpeg prints', () => {
    const text = 'Encoders:\n ------\n V....D libx264    H.264\n  E  mov,mp4   QuickTime\n'

    expect([...listedNames(text)]).toEqual(expect.arrayContaining(['libx264', 'mov', 'mp4']))
  })
})
