import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { imageMaskRefMax } from '@/core/mask/images'
import { findImagePreset } from '@/core/presets/image'
import type { UploadItem } from '@/core/schemas/upload-item'
import {
  type MaskRefsBridge,
  registerMaskRefsBridgeProvider,
} from '@/features/shared/mask-editor-request'

import { maskRefIdsOf } from './mask-doc'
import { switchMaskModelTo } from './mask-model-switch'
import {
  currentImagePreset,
  defaultMaskPreset,
  maskModelSwitch,
  maskPresetForRecord,
  NO_MASK_MODEL_HINT,
  noMaskModelReason,
} from './preset'
import { useImageGeneratorStore } from './store'

function maskRefsSubscribe(listener: () => void): () => void {
  return useImageGeneratorStore.subscribe(listener)
}

function maskRefIds(): string[] {
  return maskRefIdsOf(useImageGeneratorStore.getState().maskDoc)
}

function maskRefUploads(): UploadsById {
  return useImageGeneratorStore.getState().uploadsById
}

function addMaskRef(item: UploadItem): void {
  useImageGeneratorStore.getState().addMaskRefs([item])
}

function removeMaskRef(id: string): void {
  useImageGeneratorStore.getState().removeMaskRef(id)
}

function maskRefMax(): number {
  return imageMaskRefMax(currentImagePreset(useImageGeneratorStore.getState().presetId))
}

function maskModelReason(): string | null {
  return (
    maskModelSwitch(currentImagePreset(useImageGeneratorStore.getState().presetId))?.reason ?? null
  )
}

function maskModelSwitchLabel(): string {
  const target = defaultMaskPreset()

  if (isNil(target)) {
    return ''
  }

  return `Switch to ${target.title}`
}

function switchMaskModel(): void {
  const target = defaultMaskPreset()

  if (isNil(target)) {
    return
  }

  switchMaskModelTo(target)
}

function resolveForRecord(recordPresetId: string): string | null {
  const state = useImageGeneratorStore.getState()
  const previousId = state.presetId
  const target = maskPresetForRecord(recordPresetId, previousId)

  if (isNil(target)) {
    return null
  }

  switchMaskModelTo(target)

  return target.id
}

function getRecordOpenReason(recordPresetId: string): string {
  const record = findImagePreset(recordPresetId)

  if (isNil(record)) {
    return NO_MASK_MODEL_HINT
  }

  return noMaskModelReason(record)
}

/**
 * Live view of the image generator refs for the open mask editor.
 */
export function maskRefsBridge(): MaskRefsBridge {
  return {
    getMax: maskRefMax,
    getModelReason: maskModelReason,
    getModelSwitchLabel: maskModelSwitchLabel,
    onSwitchModel: switchMaskModel,
    resolveForRecord,
    getRecordOpenReason,
    subscribe: maskRefsSubscribe,
    getIds: maskRefIds,
    getUploads: maskRefUploads,
    add: addMaskRef,
    remove: removeMaskRef,
  }
}

// The tools tree opens the editor from history and cannot import this module.
registerMaskRefsBridgeProvider(maskRefsBridge)
