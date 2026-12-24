'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import { attachedOutputId } from '@/core/media/attached-output'
import type { UploadItem } from '@/core/schemas/upload-item'
import { REFERENCE_ONLY_IMAGES, referenceBlockReason } from '@/features/generator/reference-rules'
import { pickerAnchor } from '@/features/media-picker/picker/anchors'
import { type IsPickerCurrent, runOutputOnce } from '@/features/media-picker/picker/picker-run'
import {
  openMediaPicker,
  outputIdentity,
  type PickerCandidate,
  type PickerOutputCandidate,
} from '@/features/media-picker/picker/store'
import { attachedText } from '@/features/shared/reference-outcome'
import { useUploadsById } from '@/features/shared/use-uploads-by-id'
import { createImageOutputUpload } from '@/lib/api/images'
import { toastError } from '@/lib/notify'

import { addImageReferences, confirmMaskReplacedByReference } from './mask-replace'
import { currentImagePreset, imageReferenceMax } from './preset'
import { useImageGeneratorStore } from './store'

function useReferenceIds(): string[] {
  return useImageGeneratorStore((state) => {
    return state.references
  })
}

function getReferenceIds(): string[] {
  return useImageGeneratorStore.getState().references
}

const usePickerUploadsById = () => {
  return useUploadsById(useImageGeneratorStore)
}

export function imageCanAdd(item: PickerCandidate): string | null {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)
  const max = imageReferenceMax(preset)
  const kindMax = item.kind === 'image' ? max : 0

  return referenceBlockReason({
    kind: item.kind,
    max: kindMax,
    room: Math.max(0, max - state.references.length),
    isAttached: state.references.includes(item.id),
    isImageOnly: true,
  })
}

function toggleReference(item: UploadItem): void {
  const state = useImageGeneratorStore.getState()

  if (state.references.includes(item.id)) {
    state.removeReference(item.id)

    return
  }

  addImageReferences([item])
}

function addReference(item: UploadItem): void {
  addImageReferences([item])
}

function canAddOutput(candidate: PickerOutputCandidate): string | null {
  const state = useImageGeneratorStore.getState()
  const preset = currentImagePreset(state.presetId)

  if (candidate.recordKind !== 'image' || isNil(candidate.outputId)) {
    return REFERENCE_ONLY_IMAGES
  }

  const max = imageReferenceMax(preset)

  return referenceBlockReason({
    kind: candidate.recordKind,
    max,
    room: Math.max(0, max - state.references.length),
    isImageOnly: true,
  })
}

function attachedImageId(candidate: PickerOutputCandidate): string | null {
  const { references, uploadsById } = useImageGeneratorStore.getState()

  return attachedOutputId({
    output: outputIdentity(candidate),
    attachedIds: references,
    uploadsById,
  })
}

async function linkOutput(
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

    const state = useImageGeneratorStore.getState()

    // The same file can be attached under another identity. The fresh one marks this tile.
    if (state.references.includes(upload.id)) {
      state.upsertUploads([upload])

      return false
    }

    const blocked = imageCanAdd(upload)

    if (!isNil(blocked)) {
      toast.error(blocked)

      return false
    }

    if (!(await confirmMaskReplacedByReference())) {
      return false
    }

    state.addReferences([upload])

    return true
  } catch (error) {
    toastError(error)

    return false
  }
}

async function toggleOutput(candidate: PickerOutputCandidate): Promise<void> {
  const attachedId = attachedImageId(candidate)

  if (!isNil(attachedId)) {
    useImageGeneratorStore.getState().removeReference(attachedId)

    return
  }

  await runOutputOnce(candidate, (isCurrent) => {
    return linkOutput(candidate, isCurrent)
  })
}

/**
 * Puts another image into a slot. Refuses one that already has its own slot.
 */
export function replaceImageReference(id: string, item: UploadItem): boolean {
  const { references, uploadsById, replaceReference } = useImageGeneratorStore.getState()

  if (item.id !== id && references.includes(item.id)) {
    toast.error(attachedText({ id: item.id, references, uploadsById }))

    return false
  }

  replaceReference(id, item)

  return true
}

/**
 * Opens the picker to swap one image reference for another.
 */
export function openImageReplacePicker(id: string): void {
  openMediaPicker({
    openerKey: `image:references:replace:${id}`,
    kinds: ['image'],
    generations: 'image',
    anchor: pickerAnchor('image-prompt'),
    placement: 'top',
    width: 'anchor',
    mode: {
      kind: 'pick',
      onPick: (item) => {
        return replaceImageReference(id, item)
      },
    },
  })
}

/**
 * Opens the media picker in image reference toggle mode.
 */
export function openReferencePicker(): void {
  openMediaPicker({
    openerKey: 'image:references',
    kinds: ['image'],
    generations: 'image',
    anchor: pickerAnchor('image-prompt'),
    placement: 'top',
    width: 'anchor',
    mode: {
      kind: 'toggle',
      useSelectedIds: useReferenceIds,
      getSelectedIds: getReferenceIds,
      useUploadsById: usePickerUploadsById,
      canAdd: imageCanAdd,
      onToggle: toggleReference,
      onAdd: addReference,
    },
    output: {
      canAdd: canAddOutput,
      selection: { useIds: useReferenceIds, attachedId: attachedImageId },
      onToggle: toggleOutput,
    },
  })
}
