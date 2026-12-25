import { isEmpty, isNil, pick } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import { isStyleSetting } from '@/core/editor/setting-ids'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { NEUTRAL_GRADE, type PictureStats } from '@/core/grade/grade'
import { useGradeClipboard } from '@/features/tools/grade/grade-clipboard'

import { useEditorStore } from './editor-store'

const SHARED_FIELDS = {
  grade: ['grade'],
  mask: ['mask'],
  style: ['look', 'lookAmount', 'adjust', 'effects'],
} as const satisfies Record<string, readonly (keyof EditorClip)[]>

export type SharedStyle = keyof typeof SHARED_FIELDS

type ClipStyle = Pick<EditorClip, 'look' | 'lookAmount' | 'adjust' | 'effects' | 'lines'>

type StyleChange = (clip: EditorClip) => EditorClip

interface StyleClipboard {
  style: ClipStyle | null
}

/** Copied filter and effects, until the app closes. A copied grade is shared with the Grade tool. */
export const useStyleClipboard = create<StyleClipboard>(() => {
  return { style: null }
})

function takesStyle(clip: EditorClip): boolean {
  return clip.kind === 'video' || clip.kind === 'image'
}

/** One group of settings of a clip. A filter and effects come with the points that move them. */
function styleOf(clip: EditorClip, style: SharedStyle): Partial<EditorClip> {
  if (style !== 'style') {
    return pick(clip, SHARED_FIELDS[style])
  }

  return clipStyle(clip)
}

function clipStyle(clip: EditorClip): ClipStyle {
  const lines = clip.lines.filter((line) => {
    return isStyleSetting(line.setting)
  })

  return { ...pick(clip, SHARED_FIELDS.style), lines }
}

/** Settings from somewhere else belong to the clip now. Its own points of them go. */
function restyled(clip: EditorClip, values: Partial<EditorClip>): EditorClip {
  const next = { ...clip, ...values }

  if ('grade' in values) {
    next.gradeVersionId = null
  }

  if (!isNil(values.lines)) {
    const rest = clip.lines.filter((line) => {
      return !isStyleSetting(line.setting)
    })

    next.lines = [...rest, ...values.lines]
  }

  return next
}

/** Copies settings of the selected clip to the other picked ones, or to all when it is alone. */
export function shareStyle(style: SharedStyle): void {
  const { selectedId, extraIds, edit } = useEditorStore.getState()

  edit((project) => {
    const source = findClip(project, selectedId)

    if (isNil(source)) {
      return project
    }

    const shared = styleOf(source, style)

    const clips = project.clips.map((clip) => {
      const isWanted = isEmpty(extraIds) || extraIds.includes(clip.id)

      if (!isWanted || !takesStyle(clip) || clip.id === source.id) {
        return clip
      }

      return restyled(clip, shared)
    })

    return { ...project, clips }
  })
}

/** Changes the selected clip and the other picked ones as one undo step. */
function editPicked(change: StyleChange): void {
  const { selectedId, extraIds, edit } = useEditorStore.getState()

  edit((project) => {
    const clips = project.clips.map((clip) => {
      const isPicked = clip.id === selectedId || extraIds.includes(clip.id)

      if (!isPicked || !takesStyle(clip)) {
        return clip
      }

      return change(clip)
    })

    return { ...project, clips }
  })
}

export function copyClipStyle(clip: EditorClip): void {
  useStyleClipboard.setState({ style: clipStyle(clip) })
  toast.success('Filter and effects copied')
}

export function pasteClipStyle(): void {
  const { style } = useStyleClipboard.getState()

  if (isNil(style)) {
    return
  }

  editPicked((clip) => {
    return restyled(clip, style)
  })
}

export function copyClipGrade(clip: EditorClip): void {
  useGradeClipboard.getState().copy(clip.grade ?? NEUTRAL_GRADE)
  toast.success('Adjustments copied')
}

/** `stats` measure the selected clip. A copied match is measured again on it, like in the tool. */
export function pasteClipGrade(stats: PictureStats | null): void {
  const { grade } = useGradeClipboard.getState()
  const { selectedId } = useEditorStore.getState()

  if (isNil(grade)) {
    return
  }

  editPicked((clip) => {
    let { match } = grade

    if (!isNil(match) && !isNil(stats) && clip.id === selectedId) {
      match = { ...match, source: stats }
    }

    return restyled(clip, { grade: { ...grade, match } })
  })
}
