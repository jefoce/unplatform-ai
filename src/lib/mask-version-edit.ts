'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'
import { create } from 'zustand'

import { isNonEmptyString } from '@/core/guards'
import type { EditVersion } from '@/core/schemas/edit-stack'
import type { ImageRecord } from '@/core/schemas/image-record'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { getImage } from '@/lib/api/images'
import { imageRecordKey } from '@/lib/api/swr-keys'

export const MASK_EDIT_LABEL = 'Edit mask'

export const MASK_EDIT_UNAVAILABLE = 'The mask settings for this version are not available'

/**
 * Target of the mask reopen action, built from a mask version and its generation.
 */
export interface MaskVersionTarget {
  generationId: string
  parentVersionId: string
}

interface MaskVersionEditRequestStore {
  request: MaskVersionTarget | null
  open: (request: MaskVersionTarget) => void
  clear: () => void
}

/**
 * Carries one mask reopen from a version row to the image prompt bar.
 */
export const useMaskVersionEditRequestStore = create<MaskVersionEditRequestStore>((set) => {
  const handleOpen = (request: MaskVersionTarget) => {
    set({ request })
  }

  const handleClear = () => {
    set({ request: null })
  }

  return { request: null, open: handleOpen, clear: handleClear }
})

/**
 * Asks the image generator to reopen the mask behind one version.
 */
export function requestMaskVersionEdit(target: MaskVersionTarget): void {
  useMaskVersionEditRequestStore.getState().open(target)
}

/**
 * Drops a request once the prompt bar handled it.
 */
export function clearMaskVersionEditRequest(): void {
  useMaskVersionEditRequestStore.getState().clear()
}

/**
 * True for a visible Mask edit version.
 */
export function isMaskEditVersion(version: EditVersion): boolean {
  return version.hidden !== true && version.label === TOOL_CATALOG.mask.label
}

/**
 * Reopen target of one mask version, null when its generation or mask doc is gone.
 */
function maskVersionTargetOf(
  version: EditVersion,
  generation: ImageRecord | null,
): MaskVersionTarget | null {
  if (isNil(generation) || isNil(generation.input.maskDoc)) {
    return null
  }

  if (isNil(generation.input.maskPrimaryImageId)) {
    return null
  }

  const generationId = version.generationId

  if (!isNonEmptyString(generationId)) {
    return null
  }

  const parentVersionId = version.parentId ?? generation.input.maskDoc.primaryVersionId

  if (!isNonEmptyString(parentVersionId)) {
    return null
  }

  return { generationId, parentVersionId }
}

function generationKey(generationId: string | null): string | null {
  if (isNil(generationId)) {
    return null
  }

  return imageRecordKey(generationId)
}

export function useMaskVersionTarget(version: EditVersion): MaskVersionTarget | null {
  const generationId = version.generationId ?? null

  const { data } = useSWR(generationKey(generationId), async () => {
    if (isNil(generationId)) {
      return null
    }

    return getImage(generationId)
  })

  return maskVersionTargetOf(version, data ?? null)
}
