'use client'

import { useState } from 'react'
import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { EditStack } from '@/core/schemas/edit-stack'
import { combineMasks } from '@/core/tools/mask/masks'
import { applyEditMask } from '@/lib/api/tools'
import { refreshHistoryFeeds } from '@/lib/history-feed-refresh'
import { refreshImages } from '@/lib/image-feed-refresh'
import { toastError } from '@/lib/notify'

import { closeMaskEditor } from './mask-editor-store'
import { encodeMask } from './mask-encode'
import type { MaskEditorTarget } from './use-mask-target'

interface UseMaskCutoutParams {
  target: MaskEditorTarget | null
  masks: Uint8Array[]
  hasContent: boolean
  save: () => Promise<void>
  mutate: () => Promise<EditStack | undefined>
}

export interface MaskCutoutState {
  isCutting: boolean
  canCutout: boolean
  onCutout: () => Promise<void>
}

export function useMaskCutout(params: UseMaskCutoutParams): MaskCutoutState {
  const { target, masks, hasContent, save, mutate } = params
  const [isCutting, setIsCutting] = useState(false)
  const canCutout = !isNil(target) && !isNil(target.recordId) && hasContent

  const onCutout = async () => {
    if (isNil(target) || isNil(target.recordId) || !hasContent || isCutting) {
      return
    }

    const recordId = target.recordId

    setIsCutting(true)

    try {
      await save()

      const mask = combineMasks(masks, target.width * target.height)

      const dataUrl = await encodeMask({
        mask,
        width: target.width,
        height: target.height,
      })

      await applyEditMask({
        recordId,
        versionId: target.versionId,
        mask: dataUrl,
        mode: 'cutout',
      })

      await mutate()
      await Promise.all([refreshHistoryFeeds(), refreshImages()])
      toast.success('Cut out saved as a new version')
      closeMaskEditor()
    } catch (error) {
      toastError(error)
    } finally {
      setIsCutting(false)
    }
  }

  return { isCutting, canCutout, onCutout }
}
