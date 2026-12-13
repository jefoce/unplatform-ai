import { isNil } from 'lodash-es'

import { canTakeMask } from '@/core/mask/images'
import type { ImagePreset } from '@/core/presets/image/types'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import type { ToolKind } from '@/core/tools/tool-kind'

import { noMaskModelReason } from './preset'

export interface MaskModePlanParams {
  toolKind: ToolKind | null
  preset: ImagePreset
  target: ImagePreset | null
}

export interface MaskModeOpen {
  kind: 'open'
}

export interface MaskModeBlocked {
  kind: 'blocked'
  message: string
}

export interface MaskModeConfirm {
  kind: 'confirm'
  title: string
  message: string
  targetId: string | null
  isModelSwitch: boolean
}

export type MaskModePlan = MaskModeOpen | MaskModeBlocked | MaskModeConfirm

interface MaskModeMessageParams extends MaskModePlanParams {
  isToolSwitch: boolean
  isMaskCapable: boolean
}

function maskModeMessage(params: MaskModeMessageParams): string {
  const { toolKind, preset, target, isToolSwitch, isMaskCapable } = params
  const parts: string[] = []

  if (isToolSwitch && !isNil(toolKind)) {
    parts.push(`The bar leaves ${TOOL_CATALOG[toolKind].label} mode.`)
  }

  if (!isMaskCapable && !isNil(target)) {
    parts.push(`${preset.title} can't use masks. Switch to ${target.title}.`)
  }

  return parts.join(' ')
}

/**
 * Warning before Use mask leaves a tool or switches an unsupported model.
 */
export function maskModePlan(params: MaskModePlanParams): MaskModePlan {
  const { toolKind, preset, target } = params
  const isToolSwitch = !isNil(toolKind) && toolKind !== 'mask'
  const isMaskCapable = canTakeMask(preset)

  if (isMaskCapable && !isToolSwitch) {
    return { kind: 'open' }
  }

  if (!isMaskCapable && isNil(target)) {
    return { kind: 'blocked', message: noMaskModelReason(preset) }
  }

  return {
    kind: 'confirm',
    title: 'Switch to mask mode?',
    message: maskModeMessage({ toolKind, preset, target, isToolSwitch, isMaskCapable }),
    targetId: target?.id ?? null,
    isModelSwitch: !isMaskCapable,
  }
}
