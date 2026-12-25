import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { replaceClip } from '@/core/editor/edits'
import { detachAudio, type PauseResult, removePauses } from '@/core/editor/sound-edits'
import { findClip } from '@/core/editor/timeline-math'
import { type EditorClip, MAX_BEATS } from '@/core/editor/types'
import { fetchSoundAnalysis } from '@/lib/api/editor'

import { editSelected } from './editor-commands'
import { useEditorStore } from './editor-store'
import { newId } from './new-items'

/** Marks the beats on the clip. Other clips then snap to them. */
export async function markBeats(clip: EditorClip): Promise<void> {
  const { beats } = await fetchSoundAnalysis(clip.sourceRef)

  if (isEmpty(beats)) {
    toast.error('No steady beat found')

    return
  }

  // The answer can take a moment. The selection may be another clip by then.
  useEditorStore.getState().edit((project) => {
    const current = findClip(project, clip.id)

    if (isNil(current)) {
      return project
    }

    return replaceClip(project, { ...current, beats: beats.slice(0, MAX_BEATS) })
  })
}

export function clearBeats(): void {
  editSelected((clip) => {
    return { ...clip, beats: [] }
  })
}

function pauseText(result: PauseResult, fps: number): string {
  const seconds = (result.removedFrames / fps).toFixed(1)
  const text = `Removed ${result.removed} pauses, ${seconds} s shorter`

  if (result.skipped > 0) {
    return `${text}. ${result.skipped} stay, the project is full`
  }

  return text
}

/** Cuts the quiet parts out of a clip as one undo step. */
export async function cutPauses(clip: EditorClip): Promise<void> {
  const { pauses } = await fetchSoundAnalysis(clip.sourceRef)
  const { project, edit } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const result = removePauses({ project, clipId: clip.id, pauses, newId })

  if (result.removed === 0) {
    toast.error('No pauses found')

    return
  }

  edit(() => {
    return result.project
  })

  toast.success(pauseText(result, project.fps))
}

/** Puts the sound of a video on an audio track of its own. */
export function detachSound(clipId: string): void {
  const { project, edit } = useEditorStore.getState()

  if (isNil(project)) {
    return
  }

  const next = detachAudio({ project, clipId, newId })

  if (isNil(next)) {
    toast.error('No free audio track, or the project is full')

    return
  }

  edit(() => {
    return next
  })
}
