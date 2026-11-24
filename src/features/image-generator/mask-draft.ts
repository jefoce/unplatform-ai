'use client'

import { isNil } from 'lodash-es'

import { loadMaskFiles } from '@/lib/api/masks'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'

import { maskDocFiles } from './mask-doc'
import { useImageGeneratorStore } from './store'

interface LoadedMask {
  id: string
  png: string | null
}

async function loadOneMask(id: string): Promise<LoadedMask> {
  try {
    const [png] = await loadMaskFiles([id])

    return { id, png: png ?? null }
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) {
      return { id, png: null }
    }

    throw error
  }
}

/**
 * Loads persisted brush pixels, dropping the areas whose file is gone.
 */
export async function restoreMaskDraft(): Promise<void> {
  const { maskDoc, masks } = useImageGeneratorStore.getState()
  const files = maskDocFiles(maskDoc)

  if (files.length === 0 || masks.length > 0) {
    return
  }

  try {
    const loaded = await Promise.all(files.map(loadOneMask))

    const found = loaded.filter((entry) => {
      return !isNil(entry.png)
    })

    const missing = loaded.filter((entry) => {
      return isNil(entry.png)
    })

    if (missing.length > 0) {
      // eslint-disable-next-line no-console -- One line for a brush file that vanished.
      console.warn(
        `[unplatform-ai] Dropped ${String(missing.length)} mask area files that are missing`,
      )

      useImageGeneratorStore.getState().setMasks({
        masks: found.map((entry) => {
          return entry.png ?? ''
        }),
        files: found.map((entry) => {
          return entry.id
        }),
      })

      return
    }

    useImageGeneratorStore.getState().setMasks({
      masks: loaded.map((entry) => {
        return entry.png ?? ''
      }),
      files,
    })
  } catch (error) {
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
