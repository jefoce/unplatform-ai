'use client'

import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { MaskDoc } from '@/core/mask/areas'
import { joinWords } from '@/core/text'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'
import { loadMaskFiles } from '@/lib/api/masks'
import { ApiError } from '@/lib/fetcher'
import { toastError } from '@/lib/notify'

import { maskDocFiles } from './mask-doc'
import { useImageGeneratorStore } from './store'

interface RestoreParams {
  doc: MaskDoc
  loaded: LoadedMask[]
}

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

async function applyRestoredMasks(params: RestoreParams): Promise<void> {
  const { doc, loaded } = params

  const found = loaded.filter((entry) => {
    return !isNil(entry.png)
  })

  const missing = loaded.flatMap((entry, offset) => {
    if (isNil(entry.png)) {
      return [offset + 1]
    }

    return []
  })

  if (!isEmpty(missing)) {
    let label = `areas ${joinWords(missing.map(String), 'and')}`

    if (missing.length === 1) {
      label = `area ${String(missing[0])}`
    }

    toast(`Mask file missing for ${label}`)
  }

  const regions = found.map((entry, offset) => {
    const area = doc.areas.find((candidate) => {
      return candidate.maskFile === entry.id
    })

    const refIds: string[] = []

    if (!isNil(area?.refId)) {
      refIds.push(area.refId)
    }

    return { index: offset + 1, maskId: `mask-${String(offset + 1)}`, refIds }
  })

  useMaskRegionsStore.setState({ regions })

  useImageGeneratorStore.getState().setMasks({
    masks: found.map((entry) => {
      return entry.png ?? ''
    }),
    files: found.map((entry) => {
      return entry.id
    }),
  })
}

/**
 * Loads persisted brush pixels, dropping the areas whose file is gone.
 */
export async function restoreMaskDraft(): Promise<void> {
  const { maskDoc, masks } = useImageGeneratorStore.getState()
  const files = maskDocFiles(maskDoc)

  if (isNil(maskDoc) || isEmpty(files) || !isEmpty(masks)) {
    return
  }

  try {
    const loaded = await Promise.all(files.map(loadOneMask))

    await applyRestoredMasks({ doc: maskDoc, loaded })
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
