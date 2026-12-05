'use client'

import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { REFERENCE_ONLY_IMAGES, referenceBlockReason } from '@/features/generator/reference-rules'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import {
  openMediaPicker,
  outputKey,
  type PickerCandidate,
  type PickerOutputCandidate,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'
import { useUploadsById } from '@/features/shared/use-uploads-by-id'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'
import { confirmAction } from '@/ui/confirm'

import { maskRefIdsOf } from './mask-doc'
import { currentImagePreset, imageMaskRefMax, isImageMaskCapable } from './preset'
import { useImageGeneratorStore } from './store'

/**
 * Sets the mask image, asking first when one is already active.
 */
export async function chooseMaskPrimary(item: UploadItem, recordId?: string): Promise<boolean> {
  const state = useImageGeneratorStore.getState()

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

  useImageGeneratorStore.getState().setMaskPrimary(item, recordId)

  return true
}

function useMaskRefIds(): string[] {
  const doc = useImageGeneratorStore((state) => {
    return state.maskDoc
  })

  return maskRefIdsOf(doc)
}

function getMaskRefIds(): string[] {
  return maskRefIdsOf(useImageGeneratorStore.getState().maskDoc)
}

const useMaskPickerUploadsById = () => {
  return useUploadsById(useImageGeneratorStore)
}

function maskRefCanAdd(item: PickerCandidate): string | null {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)
  const max = imageMaskRefMax(preset)
  const kindMax = item.kind === 'image' ? max : 0

  return referenceBlockReason({
    kind: item.kind,
    max: kindMax,
    room: Math.max(0, max - maskRefIdsOf(state.maskDoc).length),
    isAttached: maskRefIdsOf(state.maskDoc).includes(item.id),
    isImageOnly: true,
  })
}

function toggleMaskRef(item: UploadItem): void {
  const state = useImageGeneratorStore.getState()

  if (maskRefIdsOf(state.maskDoc).includes(item.id)) {
    state.removeMaskRef(item.id)

    return
  }

  state.addMaskRefs([item])
}

function addMaskRef(item: UploadItem): void {
  useImageGeneratorStore.getState().addMaskRefs([item])
}

function canAddMaskOutput(candidate: PickerOutputCandidate): string | null {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)
  const max = imageMaskRefMax(preset)

  if (candidate.recordKind !== 'image' || isNil(candidate.outputId)) {
    return REFERENCE_ONLY_IMAGES
  }

  return referenceBlockReason({
    kind: candidate.recordKind,
    max,
    room: Math.max(0, max - maskRefIdsOf(state.maskDoc).length),
    isImageOnly: true,
  })
}

const maskInFlightOutputs = new Set<string>()

async function addMaskOutput(candidate: PickerOutputCandidate): Promise<void> {
  if (isNil(candidate.outputId)) {
    return
  }

  const key = outputKey(candidate)

  if (maskInFlightOutputs.has(key)) {
    return
  }

  maskInFlightOutputs.add(key)

  try {
    const upload = await createImageOutputUpload({
      recordId: candidate.recordId,
      outputId: candidate.outputId,
    })

    const state = useImageGeneratorStore.getState()
    const preset = currentImagePreset(state.presetId)
    const max = imageMaskRefMax(preset)

    const blocked = referenceBlockReason({
      kind: 'image',
      max,
      room: Math.max(0, max - maskRefIdsOf(state.maskDoc).length),
      isImageOnly: true,
    })

    if (!isNil(blocked)) {
      return
    }

    state.addMaskRefs([upload])
    useMediaPickerStore.getState().setOutputUpload(key, upload.id)
  } catch (error) {
    toastError(error)
  } finally {
    maskInFlightOutputs.delete(key)
  }
}

function toggleMaskOutput(candidate: PickerOutputCandidate): void {
  const key = outputKey(candidate)
  const picker = useMediaPickerStore.getState()
  const uploadId = picker.outputUploads[key]

  if (!isNil(uploadId)) {
    useImageGeneratorStore.getState().removeMaskRef(uploadId)
    picker.setOutputUpload(key, null)

    return
  }

  void addMaskOutput(candidate)
}

function canAddMaskPrimaryOutput(candidate: PickerOutputCandidate): string | null {
  if (candidate.recordKind !== 'image' || isNil(candidate.outputId)) {
    return REFERENCE_ONLY_IMAGES
  }

  return null
}

async function addMaskPrimaryOutput(candidate: PickerOutputCandidate): Promise<void> {
  if (isNil(candidate.outputId)) {
    return
  }

  const key = outputKey(candidate)

  if (maskInFlightOutputs.has(key)) {
    return
  }

  maskInFlightOutputs.add(key)

  try {
    const upload = await createImageOutputUpload({
      recordId: candidate.recordId,
      outputId: candidate.outputId,
    })

    const isChosen = await chooseMaskPrimary(upload, candidate.recordId)

    if (isChosen) {
      useMediaPickerStore.getState().setOutputUpload(key, upload.id)
    }
  } catch (error) {
    toastError(error)
  } finally {
    maskInFlightOutputs.delete(key)
  }
}

/**
 * Opens the picker for the one mask primary image.
 */
export function openMaskPrimaryPicker(): void {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)

  if (!isImageMaskCapable(preset)) {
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
        void addMaskPrimaryOutput(candidate)
      },
    },
  })
}

/**
 * Opens the normal reference picker for the extra mask refs.
 */
export function openMaskRefPicker(): void {
  openMediaPicker({
    openerKey: 'image:mask:refs',
    kinds: ['image'],
    generations: 'image',
    anchor: pickerAnchor('image-prompt'),
    placement: 'top',
    width: 'anchor',
    mode: {
      kind: 'toggle',
      useSelectedIds: useMaskRefIds,
      getSelectedIds: getMaskRefIds,
      useUploadsById: useMaskPickerUploadsById,
      canAdd: maskRefCanAdd,
      onToggle: toggleMaskRef,
      onAdd: addMaskRef,
    },
    output: {
      canAdd: canAddMaskOutput,
      onToggle: toggleMaskOutput,
      onAdd: toggleMaskOutput,
    },
  })
}
