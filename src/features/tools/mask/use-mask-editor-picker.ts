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
import type { MaskEditorRefs } from './use-mask-editor-refs'

interface UseMaskEditorPickerParams {
  refs: MaskEditorRefs
  activeRegionIndex: number
}

/**
 * Embedded picker request whose toggles add and remove mask refs.
 */
export function useMaskEditorPicker(params: UseMaskEditorPickerParams): PickerRequest {
  const { refs, activeRegionIndex } = params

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

    if (refs.max <= 0 || refs.items.length >= refs.max) {
      return `This model takes up to ${String(refs.max)} references.`
    }

    return null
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

      return
    }

    refs.add({ item, regionIndex: activeRegionIndex })
  }

  const canAddOutput = (): string | null => {
    if (refs.max <= 0 || refs.items.length >= refs.max) {
      return `This model takes up to ${String(refs.max)} references.`
    }

    return null
  }

  const onAddOutput = (item: PickerOutputCandidate): void => {
    if (isNil(item.outputId)) {
      return
    }

    createImageOutputUpload({ recordId: item.recordId, outputId: item.outputId })
      .then((upload) => {
        refs.add({ item: upload, regionIndex: activeRegionIndex })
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
