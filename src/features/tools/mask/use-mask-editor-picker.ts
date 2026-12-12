'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import type {
  PickerCandidate,
  PickerOutputCandidate,
  PickerRequest,
} from '@/features/media-picker/picker/store'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { maskPickerRequest } from './mask-picker-request'
import { maskRefLimitReason } from './mask-ref-reason'
import type { MaskEditorRefs } from './use-mask-editor-refs'

interface UseMaskEditorPickerParams {
  refs: MaskEditorRefs
  onAdd: (item: UploadItem) => void
  onUnassign: (refId: string) => void
}

/**
 * Embedded picker request whose toggles add and remove mask refs.
 */
export function useMaskEditorPicker(params: UseMaskEditorPickerParams): PickerRequest {
  const { refs, onAdd, onUnassign } = params

  const canAdd = (item: PickerCandidate): string | null => {
    if (item.kind !== 'image') {
      return 'Only images can be mask references.'
    }

    const isTracked = refs.items.some((entry) => {
      return entry.id === item.id
    })

    if (isTracked) {
      return null
    }

    return maskRefLimitReason({
      count: refs.items.length,
      max: refs.max,
      modelSwitch: refs.modelSwitch,
    })
  }

  const onToggle = (item: UploadItem): void => {
    if (item.kind !== 'image') {
      return
    }

    const isTracked = refs.items.some((entry) => {
      return entry.id === item.id
    })

    if (isTracked) {
      refs.remove(item.id)
      onUnassign(item.id)

      return
    }

    onAdd(item)
  }

  const canAddOutput = (): string | null => {
    return maskRefLimitReason({
      count: refs.items.length,
      max: refs.max,
      modelSwitch: refs.modelSwitch,
    })
  }

  const onAddOutput = (item: PickerOutputCandidate): void => {
    if (isNil(item.outputId)) {
      return
    }

    const output = {
      recordId: item.recordId,
      outputId: item.outputId,
      versionId: item.versionId,
    }

    createImageOutputUpload(output)
      .then((upload) => {
        onAdd(upload)
      })
      .catch(toastError)
  }

  return maskPickerRequest({
    canAdd,
    onToggle,
    canAddOutput,
    onAddOutput,
  })
}
