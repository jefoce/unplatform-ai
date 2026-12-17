'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { findImagePreset } from '@/core/presets/image'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import { snapshotTitle } from '@/core/record-source'
import { prepareMaskMode } from '@/features/image-generator/prepare-mask-mode'
import {
  currentImagePreset,
  maskPresetForRecord,
  noMaskModelReason,
} from '@/features/image-generator/preset'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { getImage } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { type ReuseSwapNotice } from './apply-notice'
import { applyReuseImageInput } from './image-actions'

export interface EditMaskVersionParams {
  generationId: string
  parentVersionId: string
}

/**
 * Reopens mask mode at the version a mask edit was applied to.
 */
export async function editMaskVersion(params: EditMaskVersionParams): Promise<void> {
  const { generationId, parentVersionId } = params

  try {
    const isReady = await prepareMaskMode()

    if (!isReady) {
      return
    }

    const record = await getImage(generationId)
    const previousId = useImageGeneratorStore.getState().presetId
    const target = maskPresetForRecord(record.input.presetId, previousId)

    if (isNil(target)) {
      const source = findImagePreset(record.input.presetId) ?? currentImagePreset(previousId)

      toast.error(noMaskModelReason(source))

      return
    }

    let swap: ReuseSwapNotice | undefined

    if (target.id !== record.input.presetId) {
      swap = { message: modelSwitchNotice(target.title), undoPresetId: previousId }
    }

    await applyReuseImageInput({
      input: { ...record.input, presetId: target.id },
      title: snapshotTitle(record),
      maskVersionId: parentVersionId,
      swap,
    })
  } catch (error) {
    toastError(error)
  }
}
