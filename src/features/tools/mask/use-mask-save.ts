import { useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { EditStack } from '@/core/schemas/edit-stack'
import { applyEditMask } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { closeMaskEditor } from './mask-editor-store'
import { encodeMask } from './mask-encode'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskSaveParams {
  target: MaskEditorTarget | null
  mask: Uint8Array | null
  mutate: () => Promise<EditStack | undefined>
}

export interface MaskSaveState {
  isSaving: boolean
  onSave: () => Promise<void>
}

export function useMaskSave(params: UseMaskSaveParams): MaskSaveState {
  const { target, mask, mutate } = params
  const [isSaving, setIsSaving] = useState(false)

  const onSave = async () => {
    if (isNil(target) || isNil(target.versionId) || isNil(mask) || isSaving) {
      return
    }

    setIsSaving(true)

    try {
      const dataUrl = await encodeMask({
        mask,
        width: target.width,
        height: target.height,
      })

      await applyEditMask({
        recordId: target.recordId,
        versionId: target.versionId,
        mask: dataUrl,
      })

      await mutate()
      await Promise.all([refreshHistoryFeeds(), refreshImages()])
      toast.success('Mask saved as a new version')
      closeMaskEditor()
    } catch (error) {
      toastError(error)
    } finally {
      setIsSaving(false)
    }
  }

  return { isSaving, onSave }
}
