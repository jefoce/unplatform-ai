import { isEmpty, isNil } from 'lodash-es'

import { replaceClip } from '@/core/editor/edits'
import { findClip } from '@/core/editor/timeline-math'
import { titleHeight } from '@/core/editor/title-layout'
import type { ClipTitle } from '@/core/editor/title-schema'
import { applyTitleStyle, type TitleStyle } from '@/core/editor/title-styles'
import type { EditorClip } from '@/core/editor/types'

import { useEditorStore } from '../editor-store'
import { titleBox } from '../new-items'
import { playheadSec, seekTo } from '../playback-store'

type TitleChange = (title: ClipTitle) => ClipTitle

/** The box is as high as its lines, so one line more makes the box higher, not the letters smaller. */
function keepLetterSize(clip: EditorClip, title: ClipTitle): EditorClip {
  const { box } = clip

  if (isNil(clip.title)) {
    return clip
  }

  const height = box.height * (titleHeight(title) / titleHeight(clip.title))

  return { ...clip, title, box: { ...box, height, y: box.y + (box.height - height) / 2 } }
}

/** Changes the selected title and fits its box to the text. `commit` ends the step. */
export function changeTitle(change: TitleChange): void {
  const { selectedId, drag } = useEditorStore.getState()

  drag((project) => {
    const clip = findClip(project, selectedId)

    if (isNil(clip?.title)) {
      return project
    }

    const title = change(clip.title)

    return replaceClip(project, titleBox(project, keepLetterSize(clip, title)))
  })
}

/** The same as one undo step. */
export function editTitle(change: TitleChange): void {
  changeTitle(change)
  useEditorStore.getState().commit()
}

/** Goes to where the title stands still. While it comes in there is little to see. */
export function showTitle(): void {
  const { project, selectedId } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const clip = findClip(project, selectedId)

  if (isNil(clip?.title) || clip.title.moveIn === 'none' || !isEmpty(clip.title.cues)) {
    return
  }

  const frame = Math.round(playheadSec() * project.fps) - clip.startFrame
  const inFrames = Math.ceil(clip.title.inSec * project.fps)

  if (frame >= 0 && frame < Math.min(inFrames, clip.durationFrames)) {
    seekTo((clip.startFrame + Math.min(inFrames, clip.durationFrames - 1) + 0.01) / project.fps)
  }
}

/** A style sets every value, so points of the old look would only fight it. */
export function styleTitle(style: TitleStyle): void {
  const { selectedId, edit } = useEditorStore.getState()

  edit((project) => {
    const clip = findClip(project, selectedId)

    if (isNil(clip?.title)) {
      return project
    }

    const lines = clip.lines.filter((line) => {
      return !line.setting.startsWith('title:')
    })

    const next = keepLetterSize(clip, applyTitleStyle(clip.title, style))

    return replaceClip(project, titleBox(project, { ...next, lines }))
  })

  showTitle()
}
