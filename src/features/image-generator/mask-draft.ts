'use client'

import { toast } from 'sonner'

import { loadMaskFiles } from '@/lib/api/masks'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'

import { useImageGeneratorStore } from './store'

/**
 * Loads persisted mask pixels, and clears mask mode when a file is gone.
 */
export async function restoreMaskDraft(): Promise<void> {
  const { maskFiles, masks } = useImageGeneratorStore.getState()

  if (maskFiles.length === 0 || masks.length > 0) {
    return
  }

  try {
    const pngs = await loadMaskFiles(maskFiles)

    useImageGeneratorStore.getState().setMasks(pngs)
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      useImageGeneratorStore.getState().clearMask()
      toast('Mask draft file is missing. Mask mode cleared.')

      return
    }

    toastError(error)
  }
}

/**
 * Masks for the next submit, restored from files when only ids survived a reload.
 */
export async function masksForSubmit(): Promise<string[]> {
  await restoreMaskDraft()

  return useImageGeneratorStore.getState().masks
}
