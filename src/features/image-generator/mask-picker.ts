'use client'

import { isNil } from 'lodash-es'

import { canTakeMask } from '@/core/mask/images'
import type { UploadItem } from '@/core/schemas/upload-item'
import { REFERENCE_ONLY_IMAGES } from '@/features/generator/reference-rules'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { type IsPickerCurrent, runOutputOnce } from '@/features/media-picker/picker/picker-run'
import { openMediaPicker, type PickerOutputCandidate } from '@/features/media-picker/picker/store'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

import type { MaskState } from './mask-store-types'
import { currentImagePreset } from './preset'
import { useImageGeneratorStore } from './store'

function currentMaskRecordId(state: MaskState): string | null {
  if (!isNil(state.maskSourceRecordId)) {
    return state.maskSourceRecordId
  }

  if (isNil(state.maskPrimaryImageId)) {
    return null
  }

  return state.uploadsById[state.maskPrimaryImageId]?.sourceRecordId ?? null
}

function currentMaskVersionId(state: MaskState): string | null {
  if (isNil(state.maskDoc) || isNil(state.maskDoc.primaryVersionId)) {
    if (isNil(state.maskPrimaryImageId)) {
      return null
    }

    return state.uploadsById[state.maskPrimaryImageId]?.refVersionId ?? null
  }

  return state.maskDoc.primaryVersionId
}

interface KeepsMaskParams {
  state: MaskState
  nextRecordId: string | null
  nextVersionId: string | null
}

function keepsMaskForRecord(params: KeepsMaskParams): boolean {
  const { state, nextRecordId, nextVersionId } = params

  if (isNil(state.maskPrimaryImageId) || isNil(state.maskDoc) || isNil(nextRecordId)) {
    return false
  }

  if (currentMaskRecordId(state) !== nextRecordId) {
    return false
  }

  const currentVersionId = currentMaskVersionId(state)

  return isNil(currentVersionId) || currentVersionId === nextVersionId
}

/**
 * Sets the mask image, asking first when one is already active. A picked
 * upload keeps the record it was cut from, so the edit still attaches to it.
 */
export async function chooseMaskPrimary(item: UploadItem, recordId?: string): Promise<boolean> {
  const state = useImageGeneratorStore.getState()
  const nextRecordId = recordId ?? item.sourceRecordId ?? null
  const nextVersionId = item.refVersionId ?? null

  if (keepsMaskForRecord({ state, nextRecordId, nextVersionId })) {
    useImageGeneratorStore.getState().retargetMaskPrimary(item, nextRecordId ?? undefined)

    return true
  }

  if (!isNil(state.maskPrimaryImageId) && state.maskPrimaryImageId !== item.id) {
    const isReplaced = await confirmAction({
      title: 'Replace the current mask?',
      message: 'Its areas, references and prompt will be cleared.',
      confirmLabel: 'Replace',
      cancelLabel: 'Cancel',
      tone: 'danger',
    })

    if (!isReplaced) {
      return false
    }
  }

  useImageGeneratorStore.getState().setMaskPrimary(item, nextRecordId ?? undefined)

  return true
}

function canAddMaskPrimaryOutput(candidate: PickerOutputCandidate): string | null {
  if (candidate.recordKind !== 'image' || isNil(candidate.outputId)) {
    return REFERENCE_ONLY_IMAGES
  }

  return null
}

async function addMaskPrimaryOutput(
  candidate: PickerOutputCandidate,
  isCurrent: IsPickerCurrent,
): Promise<boolean> {
  if (isNil(candidate.outputId)) {
    return false
  }

  try {
    const upload = await createImageOutputUpload({
      recordId: candidate.recordId,
      outputId: candidate.outputId,
      versionId: candidate.versionId,
    })

    if (!isCurrent()) {
      return false
    }

    return await chooseMaskPrimary(upload, candidate.recordId)
  } catch (error) {
    toastError(error)

    return false
  }
}

/**
 * Opens the picker for the one mask primary image.
 */
export function openMaskPrimaryPicker(): void {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)

  if (!canTakeMask(preset)) {
    return
  }

  openMediaPicker({
    openerKey: 'image:mask:primary',
    kinds: ['image'],
    single: true,
    generations: 'image',
    anchor: pickerAnchor('image-prompt'),
    placement: 'top',
    width: 'anchor',
    mode: {
      kind: 'pick',
      onPick: (item) => {
        void chooseMaskPrimary(item)
      },
    },
    output: {
      canAdd: canAddMaskPrimaryOutput,
      onPick: (candidate) => {
        return runOutputOnce(candidate, (isCurrent) => {
          return addMaskPrimaryOutput(candidate, isCurrent)
        })
      },
    },
  })
}
