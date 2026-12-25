import { range } from 'lodash-es'
import { describe, expect, it } from 'vitest'

import {
  EDITOR_CLIPS_MAX,
  EDITOR_ID_MAX_CHARS,
  EDITOR_MAX_BODY_BYTES,
  EDITOR_PROJECT_MAX_BYTES,
  EDITOR_TITLE_FRAMES_MAX,
  EDITOR_TITLE_PICTURES_MAX,
} from '@/core/editor/limits'
import { sizeProblem } from '@/core/editor/project-problem'
import { projectBytes } from '@/core/editor/project-size'
import { NEW_TITLE, type TitleCue } from '@/core/editor/title-schema'
import type { EditorProject } from '@/core/editor/types'

import { editorClip as clip, editorProject as project } from './helpers/editor-project'

function sentBytes(entry: unknown): number {
  return Buffer.byteLength(JSON.stringify(entry), 'utf8')
}

function cues(count: number, text: string): TitleCue[] {
  return range(count).map((index) => {
    const words = range(40).map(() => {
      return { text, frame: 0 }
    })

    return { frame: index, endFrame: index + 1, words }
  })
}

function captions(texts: string[]): EditorProject {
  return project(
    texts.map((text, index) => {
      const title = { ...NEW_TITLE, cues: cues(1000, text) }

      return clip({ id: String(index), trackId: 'V2', kind: 'title', title })
    }),
  )
}

describe('size of a project', () => {
  it('is exactly what is sent, whatever the letters are', () => {
    for (const texts of [[], ['plain'], ['schön "x"', 'مرحبا', '👋🏽']]) {
      const entry = captions(texts)

      expect(projectBytes(entry)).toBe(sentBytes(entry))
    }
  })

  it('may reach the limit, but not one byte more', () => {
    const entry = captions(['a'.repeat(80), 'a'.repeat(60)])
    const filler = clip({ id: 'filler', sourceRef: '' })
    const almost = { ...entry, clips: [...entry.clips, filler] }
    const sourceRef = 'x'.repeat(EDITOR_PROJECT_MAX_BYTES - sentBytes(almost))
    const full = { ...entry, clips: [...entry.clips, { ...filler, sourceRef }] }

    expect(sentBytes(full)).toBe(EDITOR_PROJECT_MAX_BYTES)
    expect(sizeProblem(full)).toBeNull()
    expect(sizeProblem({ ...full, name: `${full.name}x` })).toContain('too much text')
  })

  it('leaves room in a request for the longest title lists', () => {
    const names = range(EDITOR_TITLE_PICTURES_MAX).map(() => {
      return 'f'.repeat(40)
    })

    const runs = range(EDITOR_TITLE_FRAMES_MAX).map(() => {
      return { at: EDITOR_TITLE_PICTURES_MAX - 1, frames: 1 }
    })

    const lists = range(EDITOR_CLIPS_MAX).map(() => {
      return {
        clipId: '\u0001'.repeat(EDITOR_ID_MAX_CHARS),
        fromFrame: 100_000,
        names: [],
        runs: [],
      }
    })

    const titles = sentBytes(names) + sentBytes(runs) + sentBytes(lists)

    expect(titles + EDITOR_PROJECT_MAX_BYTES).toBeLessThan(EDITOR_MAX_BODY_BYTES)
  })
})
