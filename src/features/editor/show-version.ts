import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { replaceClip } from '@/core/editor/edits'
import { swapSource } from '@/core/editor/source-edits'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { fetchEditorSource } from '@/lib/api/editor'

import { useEditorStore } from './editor-store'
import { outputUpload } from './output-upload'
import { hasOwnGrade, ungradedSource } from './ungraded-source'

/** Puts another version into the clip. Place, trim, effects and a grade of its own stay. */
export async function showVersion(clip: EditorClip, versionId: string): Promise<void> {
  const { output } = await fetchEditorSource(clip.sourceRef)

  if (isNil(output)) {
    return
  }

  const { recordKind, recordId } = output
  const isImage = recordKind === 'image'
  const outputId = isImage ? versionId : null
  const upload = await outputUpload({ recordKind, recordId, outputId, versionId })
  const { ref: toRef, info, copy } = await ungradedSource(`uploads/${upload.id}`)
  let isOwnGrade = false

  useEditorStore.getState().edit((project) => {
    const before = findClip(project, clip.id)
    const next = swapSource({ project, clipId: clip.id, fromRef: clip.sourceRef, toRef, info })
    const after = findClip(next, clip.id)

    if (isNil(before) || isNil(after) || next === project) {
      return project
    }

    isOwnGrade = hasOwnGrade(before)

    if (isOwnGrade) {
      return next
    }

    return replaceClip(next, { ...after, ...copy })
  })

  if (isOwnGrade && !isNil(copy.grade)) {
    toast.info('This clip keeps its own Grade settings. Reset them to use the ones of the version')
  }
}
