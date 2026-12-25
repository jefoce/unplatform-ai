import { isNil } from 'lodash-es'

import type { EditorSourceInfo } from '@/core/editor/api'
import type { SourceGrade } from '@/core/editor/source-edits'
import { fetchEditorSource } from '@/lib/api/editor'

import { outputUpload } from './output-upload'

export interface UngradedSource {
  ref: string
  info: EditorSourceInfo

  /** Settings of the graded version. Empty when the file was never graded. */
  copy: SourceGrade
}

/**
 * A graded version as the picture it was made from, with its settings next to it. The clip
 * can change them, and nothing in History changes with it.
 */
export async function ungradedSource(ref: string): Promise<UngradedSource> {
  const info = await fetchEditorSource(ref)
  const { output } = info
  const isFinished = output?.isGraded === true
  const plain = { ref, info, copy: { grade: null, gradeVersionId: null, isFinished } }

  if (isNil(output) || isNil(output.graded)) {
    return plain
  }

  const { recordKind, recordId, versionId, graded } = output
  const { parentId, grade } = graded
  const isImage = recordKind === 'image'
  const outputId = isImage ? parentId : null

  try {
    const upload = await outputUpload({ recordKind, recordId, outputId, versionId: parentId })
    const parentRef = `uploads/${upload.id}`

    return {
      ref: parentRef,
      info: await fetchEditorSource(parentRef),
      copy: { grade, gradeVersionId: versionId, isFinished: false },
    }
  } catch {
    // The picture before the grade is gone. The finished one still looks right.
    return plain
  }
}
