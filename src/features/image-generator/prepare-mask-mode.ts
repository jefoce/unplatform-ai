'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { ImagePreset } from '@/core/presets/image/types'
import { confirmAction } from '@/ui/confirm'

import { useImageToolModeStore } from './image-tool-mode-store'
import { maskModePlan } from './mask-mode-plan'
import { switchMaskModelTo } from './mask-model-switch'
import { currentImagePreset, defaultMaskPreset, maskPresetForRecord } from './preset'
import { useImageGeneratorStore } from './store'

/**
 * Plan preset: the record model when a record is being opened, so a
 * mask-capable record never warns about the bar's default model.
 */
function maskModePreset(recordPresetId: string | undefined, barPresetId: string): ImagePreset {
  if (isNil(recordPresetId)) {
    return currentImagePreset(barPresetId)
  }

  return maskPresetForRecord(recordPresetId, barPresetId) ?? currentImagePreset(barPresetId)
}

/**
 * Leaves a tool before Use mask opens and warns when the model cannot mask.
 * With a record preset id the plan uses the record model, so a mask-capable
 * record opens directly. Returns false when the warning is cancelled.
 */
export async function prepareMaskMode(recordPresetId?: string): Promise<boolean> {
  const state = useImageGeneratorStore.getState()
  const toolKind = useImageToolModeStore.getState().toolKind
  const preset = maskModePreset(recordPresetId, state.presetId)
  const target = defaultMaskPreset()
  const plan = maskModePlan({ toolKind, preset, target })

  if (plan.kind === 'blocked') {
    toast.error(plan.message)

    return false
  }

  if (plan.kind === 'confirm') {
    const isConfirmed = await confirmAction({
      title: plan.title,
      message: plan.message,
      confirmLabel: 'Switch',
      cancelLabel: 'Cancel',
    })

    if (!isConfirmed) {
      return false
    }

    if (plan.isModelSwitch && !isNil(target) && target.id !== state.presetId) {
      switchMaskModelTo(target)
    }
  }

  if (!isNil(toolKind)) {
    useImageToolModeStore.getState().exit()
  }

  return true
}
