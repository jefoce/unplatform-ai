import { isNil } from 'lodash-es'

import { CANVAS_SIZES, type CanvasShape, safeCanvas } from '@/core/editor/canvas-sizes'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import type { PixelSize } from '@/core/media/geometry'

import { useEditorStore } from './editor-store'
import { titleBox } from './new-items'

/** Room a title keeps to the sides when the canvas gets narrow. */
const TITLE_WIDTH_MAX = 0.92

function centered(clip: EditorClip, height: number): EditorClip {
  const { box } = clip

  return { ...clip, box: { ...box, height, y: box.y + (box.height - height) / 2 } }
}

interface CanvasChange {
  before: EditorProject
  after: EditorProject
}

/** Letters keep their size against the short side and stay inside the canvas. */
function refitTitle(clip: EditorClip, change: CanvasChange): EditorClip {
  const { before, after } = change
  const shortBefore = Math.min(before.size.width, before.size.height)
  const shortAfter = Math.min(after.size.width, after.size.height)
  const pixels = clip.box.height * before.size.height * (shortAfter / shortBefore)
  const next = titleBox(after, centered(clip, pixels / after.size.height))
  const allowed = Math.max(TITLE_WIDTH_MAX, clip.box.width)

  if (next.box.width <= allowed) {
    return next
  }

  return titleBox(after, centered(next, next.box.height * (allowed / next.box.width)))
}

export function setCanvas(wanted: PixelSize): void {
  const size = safeCanvas(wanted)

  useEditorStore.getState().edit((project) => {
    if (project.size.width === size.width && project.size.height === size.height) {
      return project
    }

    const next = { ...project, size }

    const clips = project.clips.map((clip) => {
      if (clip.kind !== 'title') {
        return clip
      }

      return refitTitle(clip, { before: project, after: next })
    })

    return { ...next, clips }
  })
}

export function setCanvasShape(shape: CanvasShape): void {
  setCanvas(CANVAS_SIZES[shape])
}

/** Size of the selected clip, else of the first one with a picture. */
export function clipCanvas(project: EditorProject, selectedId: string | null): PixelSize | null {
  const selected = findClip(project, selectedId)?.sourceSize

  if (!isNil(selected)) {
    return selected
  }

  const first = project.clips.find((clip) => {
    return !isNil(clip.sourceSize)
  })

  return first?.sourceSize ?? null
}

type Background = Pick<
  EditorProject,
  'background' | 'backgroundKind' | 'backgroundBlur' | 'backgroundLight'
>

/** What shows behind the clips. `commit` ends the step. */
export function changeBackground(change: Partial<Background>): void {
  useEditorStore.getState().drag((project) => {
    return { ...project, ...change }
  })
}
