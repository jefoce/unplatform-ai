import { isEmpty, isNil, map, pick } from 'lodash-es'
import { toast } from 'sonner'

import { canSplit, duplicateClip, splitClip } from '@/core/editor/clip-edits'
import { isProjectFull, removeClip, replaceClip, trimClip } from '@/core/editor/edits'
import { pasteClips } from '@/core/editor/group-edits'
import { EDITOR_CLIPS_MAX } from '@/core/editor/limits'
import { clipEndFrame, clipsInOrder, findClip, isClipActive } from '@/core/editor/timeline-math'
import { type EditorClip, type EditorProject } from '@/core/editor/types'

import { selectedIds, useEditorStore } from './editor-store'
import { newId } from './new-items'
import { playheadSec, seekTo } from './playback-store'

function playheadFrame(project: EditorProject): number {
  return Math.round(playheadSec() * project.fps)
}

/** The selected clip, else the top clip under the playhead. */
function targetClip(project: EditorProject): EditorClip | null {
  const selected = findClip(project, useEditorStore.getState().selectedId)

  if (!isNil(selected)) {
    return selected
  }

  const under = clipsInOrder(project).filter((clip) => {
    return isClipActive(clip, playheadFrame(project))
  })

  return under.at(-1) ?? null
}

function withTarget(run: (project: EditorProject, clip: EditorClip) => void): void {
  const { project } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const clip = targetClip(project)

  if (!isNil(clip)) {
    run(project, clip)
  }
}

/** Says why nothing happened, so a key press never looks broken. */
function hasRoomForClip(project: EditorProject): boolean {
  if (isProjectFull(project)) {
    toast.error(`A project holds up to ${EDITOR_CLIPS_MAX} clips`)

    return false
  }

  return true
}

export function splitAtPlayhead(): void {
  withTarget((project, clip) => {
    const frame = playheadFrame(project)

    if (!isClipActive(clip, frame) || !hasRoomForClip(project)) {
      return
    }

    if (!canSplit(project, { clip, frame })) {
      toast.error("Can't split inside a transition or at the edge of a clip")

      return
    }

    useEditorStore.getState().edit((current) => {
      return splitClip({
        project: current,
        clipId: clip.id,
        frame,
        newId: newId(),
      })
    })
  })
}

export function trimToPlayhead(edge: 'start' | 'end'): void {
  withTarget((project, clip) => {
    const frame = playheadFrame(project)

    if (!isClipActive(clip, frame)) {
      return
    }

    useEditorStore.getState().edit((current) => {
      return trimClip({ project: current, clipId: clip.id, edge, frame })
    })
  })
}

export function deleteSelected(isRipple: boolean): void {
  const ids = selectedIds()

  if (!isEmpty(ids)) {
    useEditorStore.getState().edit((project) => {
      return ids.reduce((current, clipId) => {
        return removeClip(current, { clipId, isRipple })
      }, project)
    })
  }
}

function pickedClips(project: EditorProject): EditorClip[] {
  const ids = selectedIds()

  return project.clips.filter((clip) => {
    return ids.includes(clip.id)
  })
}

/** Copied clips. They stay when another project opens, so clips can move between projects. */
let copied: EditorClip[] = []

function insertCopies(clips: EditorClip[], frame: number): void {
  const { project, edit, selectMany } = useEditorStore.getState()

  if (isNil(project) || isEmpty(clips)) {
    return
  }

  const pasted = pasteClips({ project, clips, frame, newId })

  if (isEmpty(pasted.ids)) {
    toast.error(`A project holds up to ${EDITOR_CLIPS_MAX} clips`)

    return
  }

  edit(() => {
    return pasted.project
  })

  selectMany(pasted.ids)
}

export function copySelected(): void {
  const { project } = useEditorStore.getState()

  if (!isNil(project) && !isEmpty(selectedIds())) {
    copied = pickedClips(project)
  }
}

export function cutSelected(): void {
  copySelected()
  deleteSelected(false)
}

export function pasteCopied(): void {
  const { project } = useEditorStore.getState()

  if (!isNil(project)) {
    insertCopies(copied, playheadFrame(project))
  }
}

export function selectAll(): void {
  const { project, selectMany } = useEditorStore.getState()

  selectMany(map(project?.clips, 'id'))
}

export function duplicateSelected(): void {
  const { project, selectedId, edit, select } = useEditorStore.getState()

  if (isNil(selectedId) || isNil(project) || !hasRoomForClip(project)) {
    return
  }

  const ids = selectedIds()

  if (ids.length > 1) {
    const clips = pickedClips(project)
    const end = Math.max(...clips.map(clipEndFrame))

    insertCopies(clips, end)

    return
  }

  const copyId = newId()

  edit((project) => {
    return duplicateClip(project, { clipId: selectedId, newId: copyId })
  })

  select(copyId)
}

export function stepFrames(frames: number): void {
  const { project } = useEditorStore.getState()

  if (!isNil(project)) {
    seekTo((playheadFrame(project) + frames) / project.fps)
  }
}

/** Changes the selected clip as one undo step. */
export function editSelected(change: (clip: EditorClip) => EditorClip): void {
  changeSelected(change)
  useEditorStore.getState().commit()
}

/** Changes the selected clip while a control moves. `commit` ends it. */
export function changeSelected(change: (clip: EditorClip) => EditorClip): void {
  const { selectedId, drag } = useEditorStore.getState()

  drag((project) => {
    const clip = findClip(project, selectedId)

    if (isNil(clip)) {
      return project
    }

    return replaceClip(project, change(clip))
  })
}

const SHARED_FIELDS = {
  bars: ['fit', 'barColor', 'barBlur', 'barLight'],
  style: ['look', 'lookAmount', 'adjust', 'effects'],
} as const satisfies Record<string, readonly (keyof EditorClip)[]>

export type SharedStyle = keyof typeof SHARED_FIELDS

/** Bars belong to clips that show their whole picture. Filled ones have none. */
function takesStyle(clip: EditorClip, style: SharedStyle): boolean {
  const isPicture = clip.kind === 'video' || clip.kind === 'image'

  return isPicture && (style === 'style' || clip.fit !== 'fill')
}

/** Copies settings of the selected clip to the other picked ones, or to all when it is alone. */
export function shareStyle(style: SharedStyle): void {
  const { selectedId, extraIds, edit } = useEditorStore.getState()

  edit((project) => {
    const source = findClip(project, selectedId)

    if (isNil(source)) {
      return project
    }

    const shared = pick(source, SHARED_FIELDS[style])

    const clips = project.clips.map((clip) => {
      const isWanted = isEmpty(extraIds) || extraIds.includes(clip.id)

      if (!isWanted || !takesStyle(clip, style)) {
        return clip
      }

      return { ...clip, ...shared }
    })

    return { ...project, clips }
  })
}
