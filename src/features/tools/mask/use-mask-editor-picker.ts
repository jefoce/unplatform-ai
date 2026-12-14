'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import {
  outputKey,
  type PickerCandidate,
  type PickerOutputCandidate,
  type PickerRequest,
  useMediaPickerStore,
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

interface IsTrackedRefParams {
  refs: MaskEditorRefs
  id: string | null
}

function isTrackedRef(params: IsTrackedRefParams): boolean {
  const { refs, id } = params

  if (isNil(id)) {
    return false
  }

  return refs.items.some((entry) => {
    return entry.id === id
  })
}

interface ToggleOutputRefParams {
  refs: MaskEditorRefs
  item: PickerOutputCandidate
  onAdd: (item: UploadItem) => void
  onUnassign: (refId: string) => void
}

async function toggleOutputRef(params: ToggleOutputRefParams): Promise<void> {
  const { refs, item, onAdd, onUnassign } = params
  const key = outputKey(item)
  const picker = useMediaPickerStore.getState()
  const selected = picker.outputUploads[key]

  if (!isNil(selected) && isTrackedRef({ refs, id: selected })) {
    refs.remove(selected)
    onUnassign(selected)
    picker.setOutputUpload(key, null)

    return
  }

  if (isNil(item.outputId)) {
    return
  }

  const upload = await createImageOutputUpload({
    recordId: item.recordId,
    outputId: item.outputId,
    versionId: item.versionId,
  })

  if (isTrackedRef({ refs, id: upload.id })) {
    refs.remove(upload.id)
    onUnassign(upload.id)
    useMediaPickerStore.getState().setOutputUpload(key, null)

    return
  }

  useMediaPickerStore.getState().setOutputUpload(key, upload.id)
  onAdd(upload)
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

  const canAddOutput = (item: PickerOutputCandidate): string | null => {
    const uploadId = useMediaPickerStore.getState().outputUploads[outputKey(item)]

    if (!isNil(uploadId) && isTrackedRef({ refs, id: uploadId })) {
      return null
    }

    return maskRefLimitReason({
      count: refs.items.length,
      max: refs.max,
      modelSwitch: refs.modelSwitch,
    })
  }

  const onAddOutput = (item: PickerOutputCandidate): void => {
    void toggleOutputRef({ refs, item, onAdd, onUnassign }).catch(toastError)
  }

  return maskPickerRequest({
    canAdd,
    onToggle,
    canAddOutput,
    onAddOutput,
  })
}
