'use client'

import { isNil, keyBy } from 'lodash-es'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { UploadItem } from '@/core/schemas/upload-item'

import { currentImagePreset, imageMaskRefMax } from './preset'
import { clampReferences } from './store-references'

export interface MaskActions {
  setMaskPrimary: (item: UploadItem) => void
  clearMask: () => void
  addMaskRefs: (items: UploadItem[]) => void
  removeMaskRef: (id: string) => void
  dropMissingReferences: (ids: string[]) => void
}

interface MaskState extends MaskActions {
  presetId: string
  references: string[]
  maskPrimaryImageId: string | null
  maskRefIds: string[]
  masks: string[]
  uploadsById: UploadsById
}

type MaskSetState = StoreApi<MaskState>['setState']

type MaskGetState = StoreApi<MaskState>['getState']

/**
 * Mask primary and extra ref actions, kept out of the store creator.
 */
export function createMaskActions(set: MaskSetState, get: MaskGetState): MaskActions {
  return {
    setMaskPrimary: (item) => {
      if (item.kind !== 'image') {
        return
      }

      set((state) => {
        return {
          maskPrimaryImageId: item.id,
          masks: [],
          uploadsById: { ...state.uploadsById, [item.id]: item },
        }
      })
    },
    clearMask: () => {
      set({ maskPrimaryImageId: null, maskRefIds: [], masks: [] })
    },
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
        set({ maskPrimaryImageId: null, masks: [] })
      }

      toast('Reference removed')
    },
  }
}
