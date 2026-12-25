import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { hasOwnGrade, relinkSource } from '@/core/editor/source-edits'
import type { UploadItem } from '@/core/schemas/upload-item'

import { useEditorStore } from './editor-store'
import { type RelinkRequest, stopRelink, useMissing } from './missing-store'
import { tellOwnGrade } from './show-version'
import { ungradedSource } from './ungraded-source'

/**
 * Puts another file into every clip that used the missing one, as one undo step. Does nothing
 * when the person cancelled, picked another file or opened another project meanwhile.
 */
export async function relinkTo(upload: UploadItem, request: RelinkRequest): Promise<void> {
  const { fromRef, isCurrent } = request

  if (!isCurrent()) {
    return
  }

  const { ref: toRef, info, copy } = await ungradedSource(`uploads/${upload.id}`)
  const { project, edit } = useEditorStore.getState()

  if (isNil(project) || !isCurrent()) {
    return
  }

  const kind = upload.kind === 'unknown' ? 'video' : upload.kind

  const next = relinkSource({
    project,
    fromRef,
    toRef,
    info,
    kind,
    label: upload.originalName,
    grade: copy,
  })

  if (isNil(next)) {
    toast.error('Pick a file of the same kind')

    return
  }

  const didReset = project.clips.some((clip) => {
    return clip.sourceRef === fromRef && hasOwnGrade(clip) && copy.isFinished
  })

  edit(() => {
    return next.project
  })

  useMissing.setState((state) => {
    return {
      refs: state.refs.filter((ref) => {
        return ref !== fromRef
      }),
    }
  })

  const { isShorter } = next
  const text = isShorter ? 'Relinked. The new file is shorter, so clips got shorter' : 'Relinked'

  stopRelink()

  toast.success(text)

  if (didReset) {
    tellOwnGrade(copy)
  }
}
