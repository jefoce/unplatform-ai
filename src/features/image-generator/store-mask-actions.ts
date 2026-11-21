'use client'

import { isNil, keyBy } from 'lodash-es'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { UploadItem } from '@/core/schemas/upload-item'
import { deleteMaskFiles } from '@/lib/api/masks'
import { toastError } from '@/lib/notify'

import { currentImagePreset, imageMaskRefMax } from './preset'
import { clampReferences } from './store-references'

/**
 * Shared empty list so a ternary can pick between two plain values.
 */
export const EMPTY_MASK_FILES: string[] = []

export interface MaskActions {
  setMaskPrimary: (item: UploadItem) => void
  clearMask: () => void
  addMaskRefs: (items: UploadItem[]) => void
  removeMaskRef: (id: string) => void
  dropMissingReferences: (ids: string[]) => void
  setMasks: (masks: string[]) => void
}

interface MaskState extends MaskActions {
  presetId: string
  references: string[]
  maskPrimaryImageId: string | null
  maskRefIds: string[]
  maskFiles: string[]
  masks: string[]
  uploadsById: UploadsById
}

type MaskSetState = StoreApi<MaskState>['setState']

type MaskGetState = StoreApi<MaskState>['getState']

/**
 * Drops stored mask files that the draft no longer references.
 */
export function discardMaskFiles(ids: string[]): void {
  if (ids.length === 0) {
    return
  }

  void deleteMaskFiles(ids).catch(toastError)
}

function createMaskDraftActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'setMaskPrimary' | 'clearMask' | 'setMasks'> {
  return {
    setMaskPrimary: (item) => {
      if (item.kind !== 'image') {
        return
      }

      const previousMaskFiles = get().maskFiles

      set((state) => {
        return {
          maskPrimaryImageId: item.id,
          maskFiles: [],
          masks: [],
          uploadsById: { ...state.uploadsById, [item.id]: item },
        }
      })

      discardMaskFiles(previousMaskFiles)
    },
    clearMask: () => {
      discardMaskFiles(get().maskFiles)
      set({ maskPrimaryImageId: null, maskRefIds: [], maskFiles: [], masks: [] })
    },
    setMasks: (masks) => {
      set({ masks })
    },
  }
}

function createMaskRefActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'addMaskRefs' | 'removeMaskRef' | 'dropMissingReferences'> {
  return {
    addMaskRefs: (items) => {
      const state = get()
      const preset = currentImagePreset(state.presetId)

      const { accepted, skipped, reason } = clampReferences({
        items,
        references: state.maskRefIds,
        max: imageMaskRefMax(preset),
      })

      if (accepted.length > 0) {
        set({
          maskRefIds: [
            ...state.maskRefIds,
            ...accepted.map((item) => {
              return item.id
            }),
          ],
          uploadsById: { ...state.uploadsById, ...keyBy(accepted, 'id') },
        })
      }

      if (skipped > 0) {
        const suffix = skipped === 1 ? '' : 's'

        toast(`Skipped ${skipped} file${suffix} (${reason ?? 'unsupported file'})`)
      }
    },
    removeMaskRef: (id) => {
      set((state) => {
        return {
          maskRefIds: state.maskRefIds.filter((reference) => {
            return reference !== id
          }),
        }
      })
    },
    dropMissingReferences: (ids) => {
      const missing = new Set(ids)
      const { references, maskPrimaryImageId, maskRefIds } = get()

      const kept = references.filter((reference) => {
        return !missing.has(reference)
      })

      const isPrimaryMissing = !isNil(maskPrimaryImageId) && missing.has(maskPrimaryImageId)

      let keptMaskRefs = maskRefIds

      if (isPrimaryMissing) {
        keptMaskRefs = []
      } else {
        keptMaskRefs = maskRefIds.filter((reference) => {
          return !missing.has(reference)
        })
      }

      const hasChange =
        kept.length !== references.length ||
        keptMaskRefs.length !== maskRefIds.length ||
        isPrimaryMissing

      if (!hasChange) {
        return
      }

      set({ references: kept, maskRefIds: keptMaskRefs })

      if (isPrimaryMissing) {
        discardMaskFiles(get().maskFiles)
        set({ maskPrimaryImageId: null, maskFiles: [], masks: [] })
      }

      toast('Reference removed')
    },
  }
}

/**
 * Mask primary and extra ref actions, kept out of the store creator.
 */
export function createMaskActions(set: MaskSetState, get: MaskGetState): MaskActions {
  return {
    ...createMaskDraftActions(set, get),
    ...createMaskRefActions(set, get),
  }
}
