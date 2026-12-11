'use client'

import { flatMap, isNil, keyBy } from 'lodash-es'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import {
  MASK_DRAFT_SCHEMA_VERSION,
  type MaskArea,
  type MaskAreaRect,
  type MaskAreaShape,
  type MaskDoc,
} from '@/core/mask/areas'
import { imageMaskRefMax } from '@/core/mask/images'
import type { MaskRegion } from '@/core/mask/regions'
import type { UploadItem } from '@/core/schemas/upload-item'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { discardMaskFiles, docRemovingRef, docWithFiles, maskRefIdsOf } from './mask-doc'
import { dropMissingMaskReferences } from './mask-drop-missing'
import { refreshMaskPrompt, resetMaskPromptLines, startMaskPrompt } from './mask-prompt'
import { currentImagePreset } from './preset'
import { clampReferences } from './store-references'

export interface MaskActions {
  setMaskPrimary: (item: UploadItem, sourceRecordId?: string) => void
  restoreMask: (params: RestoreMaskParams) => void
  detachMask: () => void
  clearMask: () => void
  addMaskRefs: (items: UploadItem[]) => void
  removeMaskRef: (id: string) => void
  moveMaskRefs: (order: string[]) => void
  dropMissingReferences: (ids: string[]) => void
  setMasks: (params: SetMasksParams) => void
}

interface SetMasksParams {
  masks: string[]
  files: string[]
  rects?: readonly (MaskAreaRect | null)[]
  shapes?: readonly MaskAreaShape[]
  regions?: readonly MaskRegion[]
}

interface RestoreMaskParams {
  doc: MaskDoc
  primaryImageId: string
  sourceRecordId: string | null
  prompt: string
  uploads: UploadItem[]
}

interface MaskState extends MaskActions {
  presetId: string
  prompt: string
  references: string[]
  maskPrimaryImageId: string | null
  maskSourceRecordId?: string | null
  maskDoc: MaskDoc | null
  masks: string[]
  maskSavedPrompt: string | null
  uploadsById: UploadsById
}

export type MaskSetState = StoreApi<MaskState>['setState']

export type MaskGetState = StoreApi<MaskState>['getState']

/**
 * Empty document that starts a mask session.
 */
function emptyMaskDoc(primaryImageId: string, primaryVersionId: string | null = null): MaskDoc {
  return {
    schemaVersion: MASK_DRAFT_SCHEMA_VERSION,
    primaryImageId,
    primaryVersionId,
    areas: [],
  }
}

function refPlaceholder(refId: string): MaskArea {
  return {
    id: `ref-${refId}`,
    shape: 'brush',
    rect: null,
    maskFile: null,
    refId,
    refVersionId: null,
    createdAt: new Date().toISOString(),
  }
}

function createMaskDraftActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'setMaskPrimary' | 'restoreMask' | 'detachMask' | 'clearMask' | 'setMasks'> {
  return {
    restoreMask: (params) => {
      const { doc, primaryImageId, sourceRecordId, prompt, uploads } = params

      resetMaskPromptLines()
      discardMaskFiles(get().maskDoc)

      set({
        maskPrimaryImageId: primaryImageId,
        maskSourceRecordId: sourceRecordId,
        maskDoc: doc,
        masks: [],
        maskSavedPrompt: prompt,
        uploadsById: { ...get().uploadsById, ...keyBy(uploads, 'id') },
        prompt,
        references: [],
      })
    },
    setMaskPrimary: (item, sourceRecordId) => {
      const previous = get()

      if (previous.maskPrimaryImageId === item.id) {
        return
      }

      const preset = currentImagePreset(previous.presetId)
      const uploads = { ...previous.uploadsById, [item.id]: item }
      const doc = emptyMaskDoc(item.id, item.refVersionId ?? null)
      const userText = previous.maskSavedPrompt ?? previous.prompt

      syncMaskRegionCount(1)
      discardMaskFiles(previous.maskDoc)

      set({
        maskPrimaryImageId: item.id,
        maskSourceRecordId: sourceRecordId ?? null,
        maskDoc: doc,
        masks: [],
        maskSavedPrompt: userText,
        uploadsById: uploads,
        prompt: startMaskPrompt({ preset, doc, uploads, userText }),
        references: [],
      })
    },
    detachMask: () => {
      const previous = get()

      syncMaskRegionCount(1)

      set({
        maskPrimaryImageId: null,
        maskSourceRecordId: null,
        maskDoc: null,
        masks: [],
        maskSavedPrompt: null,
        prompt: previous.maskSavedPrompt ?? previous.prompt,
      })
    },
    clearMask: () => {
      const previous = get()

      discardMaskFiles(previous.maskDoc)
      previous.detachMask()
    },
    setMasks: (params) => {
      const { masks, files, rects, shapes, regions: nextRegions } = params
      const state = get()
      const preset = currentImagePreset(state.presetId)
      const regions = nextRegions ?? useMaskRegionsStore.getState().regions
      const base = state.maskDoc ?? emptyMaskDoc(state.maskPrimaryImageId ?? '')
      const doc = docWithFiles({ doc: base, files, regions, rects, shapes })

      set({
        maskDoc: doc,
        masks: [...masks],
        prompt: refreshMaskPrompt({
          preset,
          doc,
          uploads: state.uploadsById,
          currentPrompt: state.prompt,
        }),
      })
    },
  }
}

function skippedToast(skipped: number, reason: string | null): void {
  if (skipped === 0) {
    return
  }

  const suffix = skipped === 1 ? '' : 's'

  toast(`Skipped ${skipped} file${suffix} (${reason ?? 'unsupported file'})`)
}

function createMaskRefActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'addMaskRefs' | 'removeMaskRef' | 'moveMaskRefs' | 'dropMissingReferences'> {
  return {
    addMaskRefs: (items) => {
      const state = get()

      if (isNil(state.maskPrimaryImageId) || isNil(state.maskDoc)) {
        return
      }

      const preset = currentImagePreset(state.presetId)

      const refIds = maskRefIdsOf(state.maskDoc)

      const { accepted, skipped, reason } = clampReferences({
        items,
        references: refIds,
        max: imageMaskRefMax(preset),
      })

      if (accepted.length > 0) {
        const uploads = { ...state.uploadsById, ...keyBy(accepted, 'id') }

        const doc: MaskDoc = {
          ...state.maskDoc,
          areas: [
            ...state.maskDoc.areas,
            ...accepted.map((item) => {
              return refPlaceholder(item.id)
            }),
          ],
        }

        set({
          maskDoc: doc,
          uploadsById: uploads,
          prompt: refreshMaskPrompt({
            preset,
            doc,
            uploads,
            currentPrompt: state.prompt,
          }),
        })
      }

      skippedToast(skipped, reason)
    },
    removeMaskRef: (id) => {
      const state = get()

      if (isNil(state.maskDoc)) {
        return
      }

      const doc = docRemovingRef(state.maskDoc, id)

      set({
        maskDoc: doc,
        prompt: refreshMaskPrompt({
          preset: currentImagePreset(state.presetId),
          doc,
          uploads: state.uploadsById,
          currentPrompt: state.prompt,
        }),
      })
    },
    moveMaskRefs: (order) => {
      set((state) => {
        const doc = state.maskDoc

        if (isNil(doc)) {
          return {}
        }

        const unlinked = doc.areas.filter((area) => {
          return isNil(area.refId)
        })

        const linked = flatMap(order, (refId) => {
          return doc.areas.filter((area) => {
            return area.refId === refId
          })
        })

        return { maskDoc: { ...doc, areas: [...linked, ...unlinked] } }
      })
    },
    dropMissingReferences: (ids) => {
      dropMissingMaskReferences({ set, get, ids })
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
