import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { relinkSource } from '@/core/editor/source-edits'
import type { UploadItem } from '@/core/schemas/upload-item'
import { fetchEditorSource } from '@/lib/api/editor'

import { useEditorStore } from './editor-store'
import { stopRelink, useMissing } from './missing-store'

/** Puts another file into every clip that used the missing one, as one undo step. */
export async function relinkTo(upload: UploadItem, fromRef: string): Promise<void> {
  const toRef = `uploads/${upload.id}`
  const info = await fetchEditorSource(toRef)
  const { project, edit } = useEditorStore.getState()

  if (isNil(project)) {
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
  })

  if (isNil(next)) {
    toast.error('Pick a file of the same kind')

    return
  }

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
}
