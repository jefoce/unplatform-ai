import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { hasOwnGrade, type SourceGrade, swapSource } from '@/core/editor/source-edits'
import { findClip } from '@/core/editor/timeline-math'
import type { EditorClip } from '@/core/editor/types'
import { fetchEditorSource } from '@/lib/api/editor'

import { useEditorStore } from './editor-store'
import { outputUpload } from './output-upload'
import { projectVisit } from './project-visit'
import { type UngradedSource, ungradedSource } from './ungraded-source'

/** Newest pick of each clip. An older one that loads longer must not win. */
const picks = new Map<string, string>()

/** Tells what became of a grade the person had made for this clip. */
export function tellOwnGrade(next: SourceGrade): void {
  if (next.isFinished) {
    toast.info('This version has its colors built in, so the adjustments of the clip were reset')
  } else if (!isNil(next.grade)) {
    toast.info('This clip keeps its own adjustments. Reset them to use the ones of the version')
  }
}

async function versionSource(clip: EditorClip, versionId: string): Promise<UngradedSource | null> {
  const { output } = await fetchEditorSource(clip.sourceRef)

  if (isNil(output)) {
    return null
  }

  const { recordKind, recordId } = output
  const isImage = recordKind === 'image'
  const outputId = isImage ? versionId : null
  const upload = await outputUpload({ recordKind, recordId, outputId, versionId })

  return ungradedSource(`uploads/${upload.id}`)
}

/** Puts another version into the clip. Place, trim, effects and a grade of its own stay. */
export async function showVersion(clip: EditorClip, versionId: string): Promise<void> {
  const isSameVisit = projectVisit()
  const pick = crypto.randomUUID()

  picks.set(clip.id, pick)

  let source: UngradedSource | null = null
  let isNewest = false

  try {
    source = await versionSource(clip, versionId)
  } finally {
    isNewest = picks.get(clip.id) === pick

    if (isNewest) {
      picks.delete(clip.id)
    }
  }

  const { project, edit } = useEditorStore.getState()

  if (isNil(source) || isNil(project) || !isNewest || !isSameVisit()) {
    return
  }

  const { ref: toRef, info, copy } = source
  const before = findClip(project, clip.id)

  const next = swapSource({
    project,
    clipId: clip.id,
    fromRef: clip.sourceRef,
    toRef,
    info,
    grade: copy,
  })

  if (isNil(before) || next === project) {
    return
  }

  edit(() => {
    return next
  })

  if (hasOwnGrade(before)) {
    tellOwnGrade(copy)
  }
}
