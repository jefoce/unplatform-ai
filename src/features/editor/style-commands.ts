import { compact, isEmpty, isEqual, isNil, keyBy, map, pick, uniq } from 'lodash-es'
import { toast } from 'sonner'
import { create } from 'zustand'

import { isStyleSetting } from '@/core/editor/setting-ids'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { type Grade, NEUTRAL_GRADE, type PictureStats } from '@/core/grade/grade'
import { useGradeClipboard } from '@/features/tools/grade/grade-clipboard'
import { toastError } from '@/lib/notify'

import { useEditorStore } from './editor-store'
import { measureSource } from './picture-stats'
import { projectVisit } from './project-visit'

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

/** The clips that can take a look, out of the given ones. */
function styledClips(ids: readonly string[]): EditorClip[] {
  const clips = useEditorStore.getState().project?.clips ?? []

  return clips.filter((clip) => {
    return ids.includes(clip.id) && takesStyle(clip)
  })
}

/** Changes the given clips as one undo step. */
function editClips(ids: readonly string[], change: StyleChange): void {
  useEditorStore.getState().edit((project) => {
    const clips = project.clips.map((clip) => {
      if (!ids.includes(clip.id) || !takesStyle(clip)) {
        return clip
      }

      return change(clip)
    })

    return { ...project, clips }
  })
}

/** Newest grade on its way to each clip. An older one that measures longer must not win. */
const gradeRuns = new Map<string, symbol>()

/**
 * Puts a grade on clips. A match depends on the picture it changes, so every source is
 * measured first. Clips that got another file or other adjustments meanwhile are left alone.
 */
async function gradeClips(ids: readonly string[], grade: Grade): Promise<void> {
  const { match } = grade
  const run = Symbol('grade')
  const isSameVisit = projectVisit()
  const targets = styledClips(ids)

  for (const { id } of targets) {
    gradeRuns.set(id, run)
  }

  if (isNil(match)) {
    editClips(ids, (clip) => {
      return restyled(clip, { grade })
    })

    return
  }

  const refs = uniq(
    targets.map((clip) => {
      return clip.sourceRef
    }),
  )

  const stats = new Map<string, PictureStats>()

  await Promise.all(
    refs.map(async (ref) => {
      stats.set(ref, await measureSource(ref))
    }),
  )

  if (!isSameVisit()) {
    return
  }

  const before = keyBy(targets, 'id')

  const ready = styledClips(ids).filter((clip) => {
    const old = before[clip.id]
    const isNewest = gradeRuns.get(clip.id) === run

    return isNewest && old?.sourceRef === clip.sourceRef && isEqual(clip.grade, old.grade)
  })

  editClips(map(ready, 'id'), (clip) => {
    const source = stats.get(clip.sourceRef)

    if (isNil(source)) {
      return clip
    }

    return restyled(clip, { grade: { ...grade, match: { ...match, source } } })
  })
}

/** The other picked clips, or all of them when the selected one is alone. */
function otherIds(): string[] {
  const { project, selectedId, extraIds } = useEditorStore.getState()
  const all = project?.clips ?? []

  return all
    .map((clip) => {
      return clip.id
    })
    .filter((id) => {
      return id !== selectedId && (isEmpty(extraIds) || extraIds.includes(id))
    })
}

/** Copies settings of the selected clip to the other picked ones, or to all when it is alone. */
export function shareStyle(style: SharedStyle): void {
  const { project, selectedId } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const source = findClip(project, selectedId)

  if (isNil(source)) {
    return
  }

  if (style === 'grade' && !isNil(source.grade)) {
    gradeClips(otherIds(), source.grade).catch(toastError)

    return
  }

  const shared = styleOf(source, style)

  editClips(otherIds(), (clip) => {
    return restyled(clip, shared)
  })
}

function pickedIds(): string[] {
  const { selectedId, extraIds } = useEditorStore.getState()

  return compact([selectedId, ...extraIds])
}

export function copyClipStyle(clip: EditorClip): void {
  useStyleClipboard.setState({ style: clipStyle(clip) })
  toast.success('Filter and effects copied')
}

/** Puts the copied filter and effects on every picked clip. */
export function pasteClipStyle(): void {
  const { style } = useStyleClipboard.getState()

  if (isNil(style)) {
    return
  }

  editClips(pickedIds(), (clip) => {
    return restyled(clip, style)
  })
}

export function copyClipGrade(clip: EditorClip): void {
  useGradeClipboard.getState().copy(clip.grade ?? NEUTRAL_GRADE)
  toast.success('Adjustments copied')
}

/** Puts the copied grade on every picked clip. */
export async function pasteClipGrade(): Promise<void> {
  const { grade } = useGradeClipboard.getState()

  if (isNil(grade)) {
    return
  }

  await gradeClips(pickedIds(), grade)
}
