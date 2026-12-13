'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { confirmAction } from '@/ui/confirm'

import { maskModePlan } from './mask-mode-plan'
import { switchMaskModelTo } from './mask-model-switch'
import { currentImagePreset, defaultMaskPreset } from './preset'
import { useImageGeneratorStore } from './store'
import { useToolModeStore } from './tool-mode-store'

/**
 * Leaves a tool and moves to a mask-capable model before Use mask opens.
 * Returns false when the warning is cancelled or no mask model is ready.
 */
export async function prepareMaskMode(): Promise<boolean> {
  const state = useImageGeneratorStore.getState()
  const toolKind = useToolModeStore.getState().toolKind
  const preset = currentImagePreset(state.presetId)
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
    useToolModeStore.getState().exit()
  }

  return true
}
