'use client'

import { isNil } from 'lodash-es'

import { REFERENCE_ONLY_IMAGES } from '@/features/generator/reference-rules'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import {
  openMediaPicker,
  outputKey,
  type PickerOutputCandidate,
  useMediaPickerStore,
} from '@/features/media-picker/picker/store'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { currentImagePreset, isImageMaskCapable } from './preset'
import { useImageGeneratorStore } from './store'

const maskInFlightOutputs = new Set<string>()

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
    single: true,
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
