'use client'

import { isNil } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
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
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { currentImagePreset, imageMaskRefMax, isImageMaskCapable } from './preset'
import { useImageGeneratorStore } from './store'

function useMaskRefIds(): string[] {
  return useImageGeneratorStore((state) => {
    return state.maskRefIds
  })
}

function getMaskRefIds(): string[] {
  return useImageGeneratorStore.getState().maskRefIds
}

function useUploadsById(): UploadsById {
  return useImageGeneratorStore((state) => {
    return state.uploadsById
  })
}

function maskRefCanAdd(item: PickerCandidate): string | null {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)
  const max = imageMaskRefMax(preset)
  const kindMax = item.kind === 'image' ? max : 0

  return referenceBlockReason({
    kind: item.kind,
    max: kindMax,
    room: max - state.maskRefIds.length,
    isAttached: state.maskRefIds.includes(item.id),
    isImageOnly: true,
  })
}

function toggleMaskRef(item: UploadItem): void {
  const state = useImageGeneratorStore.getState()

  if (state.maskRefIds.includes(item.id)) {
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
    room: max - state.maskRefIds.length,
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
      room: max - state.maskRefIds.length,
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

function pickMaskOutput(candidate: PickerOutputCandidate): void {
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

    useImageGeneratorStore.getState().setMaskPrimary(upload)
    useMediaPickerStore.getState().setOutputUpload(key, upload.id)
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
    generations: 'image',
    anchor: pickerAnchor('image-prompt'),
    placement: 'top',
    width: 'anchor',
    mode: {
      kind: 'pick',
      onPick: (item) => {
        useImageGeneratorStore.getState().setMaskPrimary(item)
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
 * Opens the picker for the extra mask refs, with the active refs on the side.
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
      useUploadsById,
      canAdd: maskRefCanAdd,
      onToggle: toggleMaskRef,
      onAdd: addMaskRef,
    },
    output: {
      canAdd: canAddMaskOutput,
      onToggle: toggleMaskOutput,
      onAdd: toggleMaskOutput,
      onPick: pickMaskOutput,
    },
    strip: {
      label: 'Mask refs',
      useSelectedIds: useMaskRefIds,
      useUploadsById,
    },
  })
}
