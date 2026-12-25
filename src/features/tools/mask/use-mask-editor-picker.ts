'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { attachedOutputId } from '@/core/media/attached-output'
import type { UploadItem } from '@/core/schemas/upload-item'
import { type IsPickerCurrent, runOutputOnce } from '@/features/media-picker/picker/picker-run'
import {
  outputIdentity,
  type PickerCandidate,
  type PickerOutputCandidate,
  type PickerRequest,
} from '@/features/media-picker/picker/store'
import { refsUploadsById } from '@/features/shared/mask-refs-store'
import { REFERENCE_ALREADY_ATTACHED } from '@/features/shared/reference-outcome'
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

function attachedRefId(refs: MaskEditorRefs, item: PickerOutputCandidate): string | null {
  return attachedOutputId({
    output: outputIdentity(item),
    attachedIds: refs.items.map((entry) => {
      return entry.id
    }),
    uploadsById: refsUploadsById(refs.items),
  })
}

interface AddOutputRefParams {
  refs: MaskEditorRefs
  item: PickerOutputCandidate
  isCurrent: IsPickerCurrent
  onAdd: (item: UploadItem) => void
}

async function addOutputRef(params: AddOutputRefParams): Promise<boolean> {
  const { refs, item, isCurrent, onAdd } = params

  if (isNil(item.outputId)) {
    return false
  }

  const upload = await createImageOutputUpload({
    recordId: item.recordId,
    outputId: item.outputId,
    versionId: item.versionId,
  })

  if (!isCurrent()) {
    return false
  }

  if (isTrackedRef({ refs, id: upload.id })) {
    toast.error(REFERENCE_ALREADY_ATTACHED)

    return false
  }

  onAdd(upload)

  return true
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
    if (!isNil(attachedRefId(refs, item))) {
      return null
    }

    return maskRefLimitReason({
      count: refs.items.length,
      max: refs.max,
      modelSwitch: refs.modelSwitch,
    })
  }

  const attachedId = (item: PickerOutputCandidate): string | null => {
    return attachedRefId(refs, item)
  }

  const onToggleOutput = async (item: PickerOutputCandidate): Promise<void> => {
    const attached = attachedRefId(refs, item)

    if (!isNil(attached)) {
      refs.remove(attached)
      onUnassign(attached)

      return
    }

    try {
      await runOutputOnce(item, (isCurrent) => {
        return addOutputRef({ refs, item, isCurrent, onAdd })
      })
    } catch (error) {
      toastError(error)
    }
  }

  return maskPickerRequest({
    canAdd,
    onToggle,
    canAddOutput,
    attachedId,
    onToggleOutput,
  })
}
