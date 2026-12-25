import { describe, expect, it } from 'vitest'

import { relinkSource } from '@/core/editor/source-edits'
import type { EditorClipKind } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

interface NewFile {
  kind?: EditorClipKind
  durationSec?: number
}

function relinked(clips: Parameters<typeof project>[0], file: NewFile = {}) {
  const { kind = 'video', durationSec = 60 } = file

  return relinkSource({
    project: project(clips),
    fromRef: 'uploads/a',
    toRef: 'uploads/new',
    label: 'new.mp4',
    kind,
    info: { hasAudio: true, durationSec, width: 1280, height: 720, peaks: [], output: null },
  })
}

describe('relinking a missing file', () => {
  it('reaches every clip of the file, also its detached sound, and no other', () => {
    const result = relinked([
      clip({ sourceInSec: 3 }),
      clip({ id: 'sound', kind: 'audio', trackId: 'A1' }),
      clip({ id: 'other', startFrame: 100, sourceRef: 'uploads/b' }),
    ])

    expect(result?.isShorter).toBe(false)

    expect(result?.project.clips).toMatchObject([
      { sourceRef: 'uploads/new', sourceInSec: 3, durationFrames: 48, sourceSize: { width: 1280 } },
      { sourceRef: 'uploads/new', label: 'new.mp4' },
      { sourceRef: 'uploads/b' },
    ])
  })

  it('moves the start back before it makes a clip shorter', () => {
    const late = relinked([clip({ sourceInSec: 50 })], { durationSec: 10 })
    const short = relinked([clip({ sourceInSec: 50 })], { durationSec: 1 })

    expect(late?.project.clips[0]).toMatchObject({ sourceInSec: 8, durationFrames: 48 })
    expect(late?.isShorter).toBe(false)
    expect(short?.project.clips[0]).toMatchObject({ sourceInSec: 0, durationFrames: 24 })
    expect(short?.isShorter).toBe(true)
  })

  it('refuses a file of another kind', () => {
    expect(relinked([clip({})], { kind: 'image' })).toBeNull()
    expect(relinked([clip({})], { kind: 'audio' })).toBeNull()
  })
})
