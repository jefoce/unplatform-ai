import { isNil } from 'lodash-es'

import type { EditorSourceInfo } from '@/core/editor/api'
import type { EditorClip, EditorProject } from '@/core/editor/types'
import { fetchEditorSource } from '@/lib/api/editor'

import { outputUpload } from './output-upload'

type GradeCopy = Pick<EditorClip, 'grade' | 'gradeVersionId'>

export interface UngradedSource {
  ref: string
  info: EditorSourceInfo

  /** Settings of the graded version. Empty when the file was never graded. */
  copy: GradeCopy
}

const NO_COPY: GradeCopy = { grade: null, gradeVersionId: null }

/**
 * A graded version as the picture it was made from, with its settings next to it. The clip
 * can change them, and nothing in History changes with it.
 */
export async function ungradedSource(ref: string): Promise<UngradedSource> {
  const info = await fetchEditorSource(ref)
  const { output } = info
  const plain = { ref, info, copy: NO_COPY }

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
      copy: { grade, gradeVersionId: versionId },
    }
  } catch {
    // The picture before the grade is gone. The finished one still looks right.
    return plain
  }
}

/** True when the person changed the grade of a clip. No other version replaces it then. */
export function hasOwnGrade(clip: EditorClip): boolean {
  return !isNil(clip.grade) && isNil(clip.gradeVersionId)
}

interface GradeCopyParams {
  project: EditorProject
  ref: string
  copy: GradeCopy
}

/** Gives the clips of one source its grade, except where the person made their own. */
export function withGradeCopy(params: GradeCopyParams): EditorProject {
  const { project, ref, copy } = params

  const clips = project.clips.map((clip) => {
    if (clip.sourceRef !== ref || clip.kind === 'audio' || hasOwnGrade(clip)) {
      return clip
    }

    return { ...clip, ...copy }
  })

  return { ...project, clips }
}
