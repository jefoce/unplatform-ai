import { isNil } from 'lodash-es'

import type { UploadItem } from '@/core/schemas/upload-item'
import { confirmAction } from '@/ui/confirm'

import { useImageGeneratorStore } from './store'

/**
 * Asks to replace the active mask before a regular reference is added.
 * Returns false only when the user cancels.
 */
export async function confirmMaskReplacedByReference(): Promise<boolean> {
  const state = useImageGeneratorStore.getState()

  if (isNil(state.maskPrimaryImageId)) {
    return true
  }

  const isReplaced = await confirmAction({
    title: 'Replace the mask with a reference?',
    message: 'The mask and its areas will be removed.',
    confirmLabel: 'Replace',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })

  if (!isReplaced) {
    return false
  }

  state.detachMask()

  return true
}

/**
 * Adds regular image references, replacing an active mask after confirmation.
 */
export function addImageReferences(items: UploadItem[]): void {
  const state = useImageGeneratorStore.getState()

  if (isNil(state.maskPrimaryImageId)) {
    state.addReferences(items)

    return
  }

  void replaceMaskThenAdd(items)
}

async function replaceMaskThenAdd(items: UploadItem[]): Promise<void> {
  const isReplaced = await confirmMaskReplacedByReference()

  if (!isReplaced) {
    return
  }

  useImageGeneratorStore.getState().addReferences(items)
}
