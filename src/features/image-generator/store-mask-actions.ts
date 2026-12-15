'use client'

import { flatMap, isNil, keyBy } from 'lodash-es'
import { toast } from 'sonner'
import type { StoreApi } from 'zustand'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskDoc } from '@/core/mask/areas'
import { imageMaskRefMax } from '@/core/mask/images'
import type { ImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { syncMaskRegionCount, useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import {
  discardMaskFiles,
  docRemovingRef,
  emptyMaskDoc,
  maskModeFromDoc,
  maskRefIdsOf,
  refPlaceholder,
} from './mask-doc'
import { dropMissingMaskReferences, restoreMaskPrompt } from './mask-drop-missing'
import {
  refreshMaskPrompt,
  resetMaskPromptLines,
  rewriteMaskDocRefs,
  startMaskPrompt,
} from './mask-prompt'
import { type ApplyMaskSetParams, maskSetPatch } from './mask-set'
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
  setMasks: (params: ApplyMaskSetParams) => void
}

interface RestoreMaskParams {
  doc: MaskDoc
  primaryImageId: string
  sourceRecordId: string | null
  prompt: string
  masks: string[]
  uploads: UploadItem[]
  maskMode?: ImageMaskMode
}

interface MaskState extends MaskActions {
  presetId: string
  prompt: string
  references: string[]
  maskPrimaryImageId: string | null
  maskSourceRecordId?: string | null
  maskDoc: MaskDoc | null
  maskMode?: ImageMaskMode
  masks: string[]
  maskSavedPrompt: string | null
  uploadsById: UploadsById
}

export type MaskSetState = StoreApi<MaskState>['setState']

export type MaskGetState = StoreApi<MaskState>['getState']

function createMaskDraftActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'setMaskPrimary' | 'restoreMask' | 'detachMask' | 'clearMask' | 'setMasks'> {
  return {
    restoreMask: (params) => {
      const { doc, primaryImageId, sourceRecordId, prompt, masks, uploads } = params
      const preset = currentImagePreset(get().presetId)
      const fetched = keyBy(uploads, 'id')
      const uploadsById = { ...get().uploadsById, ...fetched }
      const restored = restoreMaskPrompt({ preset, doc, uploads: uploadsById, fetched, prompt })

      const maskMode = maskModeFromDoc({
        preset,
        doc: restored.maskDoc,
        feather: params.maskMode?.feather,
      })

      resetMaskPromptLines()
      discardMaskFiles(get().maskDoc)

      set({
        maskPrimaryImageId: primaryImageId,
        maskSourceRecordId: sourceRecordId,
        maskDoc: restored.maskDoc,
        maskMode,
        masks: [...masks],
        maskSavedPrompt: restored.prompt,
        uploadsById,
        prompt: restored.prompt,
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
        maskMode: undefined,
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
        maskMode: undefined,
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
      const { regions, ...patch } = maskSetPatch(get(), params)

      set(patch)
      useMaskRegionsStore.setState({ regions })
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

interface RemovedMaskRefParams {
  state: MaskState
  id: string
}

function removedMaskRefPatch(
  params: RemovedMaskRefParams,
): Pick<MaskState, 'maskDoc' | 'maskMode' | 'prompt'> | null {
  const { state, id } = params

  if (isNil(state.maskDoc)) {
    return null
  }

  const preset = currentImagePreset(state.presetId)
  const nextDoc = docRemovingRef(state.maskDoc, id)
  const maskDoc = rewriteMaskDocRefs({ preset, oldDoc: state.maskDoc, newDoc: nextDoc })

  return {
    maskDoc,
    maskMode: maskModeFromDoc({ preset, doc: maskDoc, feather: state.maskMode?.feather }),
    prompt: refreshMaskPrompt({
      preset,
      doc: maskDoc,
      uploads: state.uploadsById,
      currentPrompt: state.prompt,
    }),
  }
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
      const patch = removedMaskRefPatch({ state: get(), id })

      if (isNil(patch)) {
        return
      }

      set(patch)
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
