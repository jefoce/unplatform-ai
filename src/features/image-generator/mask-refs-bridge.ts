import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import { modelSwitchNotice } from '@/core/presets/reuse-notice'
import type { UploadItem } from '@/core/schemas/upload-item'
import type { MaskRefsBridge } from '@/features/shared/mask-editor-request'
import { showReuseSwap } from '@/features/shared/reuse-swap'

import { maskRefIdsOf } from './mask-doc'
import { currentImagePreset, defaultMaskPreset, imageMaskRefMax, maskModelSwitch } from './preset'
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

  const previousId = useImageGeneratorStore.getState().presetId

  useImageGeneratorStore.getState().setPreset(target.id)

  showReuseSwap({
    draftKey: 'mask-model',
    message: modelSwitchNotice(target.title),
    onUndo: () => {
      useImageGeneratorStore.getState().setPreset(previousId)
    },
  })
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
    subscribe: maskRefsSubscribe,
    getIds: maskRefIds,
    getUploads: maskRefUploads,
    add: addMaskRef,
    remove: removeMaskRef,
  }
}
