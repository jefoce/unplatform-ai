import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { placeParts, type SoundPart } from '@/core/editor/split-edits'
import type { SplitKind } from '@/core/editor/split-kinds'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { fetchSoundParts } from '@/lib/api/editor'

import { useEditorStore } from '../editor-store'
import { newId } from '../new-items'
import { runLocalJob } from './local-job'

/** The clip still plays the sound that was split. */
function isSameSound(project: EditorProject, before: EditorClip): boolean {
  const clip = findClip(project, before.id)

  return (
    clip?.sourceRef === before.sourceRef &&
    clip.sourceInSec === before.sourceInSec &&
    clip.durationFrames === before.durationFrames &&
    clip.speed === before.speed
  )
}

function place(clip: EditorClip, parts: SoundPart[]): void {
  const { project, edit } = useEditorStore.getState()

  if (isNil(project) || !isSameSound(project, clip)) {
    toast.info('The clip has changed. The parts are in Uploads')

    return
  }

  const next = placeParts({ project, clipId: clip.id, parts, newId })

  if (isNil(next)) {
    toast.error('Not enough free audio tracks. The parts are in Uploads')

    return
  }

  edit(() => {
    return next
  })

  toast.success(`Split into ${parts.length} tracks`)
}

/** Splits the sound of a clip. Its parts take its place, as one undo step. */
export async function splitClipSound(clip: EditorClip, kind: SplitKind): Promise<void> {
  const fps = useEditorStore.getState().project?.fps ?? 1

  await runLocalJob({
    kind,
    failText: 'The sound was not split',
    run: async ({ signal, onProgress }) => {
      const parts = await fetchSoundParts(clip.sourceRef, {
        signal,
        onProgress,
        body: {
          kind,
          fromSec: clip.sourceInSec,
          lengthSec: (clip.durationFrames / fps) * clip.speed,
          name: clip.label,
        },
      })

      place(clip, parts)
    },
  })
}
