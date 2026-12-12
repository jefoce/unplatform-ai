'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { ImageGenerationInput } from '@/core/schemas/image-record'
import { useImageGeneratorStore } from '@/features/image-generator/store'
import { showReuseSwap } from '@/features/shared/reuse-swap'

export interface ReuseSwapNotice {
  message: string
  undoPresetId: string
}

interface ApplyNoticeParams {
  input: ImageGenerationInput
  notice: string | null
  presetId: string
  swap?: ReuseSwapNotice
}

/**
 * Swap notice first, then the plain prompt toast.
 */
export function showApplyNotice(params: ApplyNoticeParams): void {
  const { input, notice, presetId, swap } = params

  if (!isNil(swap)) {
    showReuseSwap({
      draftKey: 'mask-model',
      message: swap.message,
      onUndo: () => {
        useImageGeneratorStore.getState().setPreset(swap.undoPresetId)
      },
    })

    return
  }

  if (isNil(notice)) {
    toast.success('Prompt loaded')

    return
  }

  showReuseSwap({
    draftKey: 'image',
    message: notice,
    presetId,
    onUndo: () => {
      useImageGeneratorStore.getState().setPreset(input.presetId)
    },
  })
}
