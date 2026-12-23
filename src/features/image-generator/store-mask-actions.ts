'use client'

import { flatMap, isEmpty, isNil, keyBy, omit } from 'lodash-es'
import { toast } from 'sonner'

import type { MaskDoc } from '@/core/mask/areas'
import { imageMaskRefMax } from '@/core/mask/images'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import {
  docRemovingRef,
  maskModeFromDoc,
  maskRefIdsOf,
  maskRegionsOf,
  refPlaceholder,
} from './mask-doc'
import { createMaskDraftActions } from './mask-draft-actions'
import { dropMissingMaskReferences } from './mask-drop-missing'
import { refreshMaskPrompt, rewriteMaskDocRefs } from './mask-prompt'
import type { MaskActions, MaskGetState, MaskSetState, MaskState } from './mask-store-types'
import { currentImagePreset } from './preset'
import { clampReferences } from './store-references'

function skippedToast(skipped: number, reason: string | null): void {
  if (skipped === 0) {
    return
  }

  const suffix = skipped === 1 ? '' : 's'

  toast(`Skipped ${String(skipped)} file${suffix} (${reason ?? 'unsupported file'})`)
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

interface AddMaskRefsStateParams {
  set: MaskSetState
  get: MaskGetState
  items: UploadItem[]
}

function addMaskRefsAction(params: AddMaskRefsStateParams): void {
  const { set, get, items } = params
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

  if (!isEmpty(accepted)) {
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
}

interface RemoveMaskRefParams {
  set: MaskSetState
  get: MaskGetState
  id: string
}

function removeMaskRefAction(params: RemoveMaskRefParams): void {
  const { set, get, id } = params
  const state = get()
  const patch = removedMaskRefPatch({ state, id })

  if (isNil(patch)) {
    return
  }

  useMaskRefsStore.getState().remove(id)
  useMaskRegionsStore.setState({ regions: maskRegionsOf(patch.maskDoc) })

  set({
    ...patch,
    uploadsById: omit(state.uploadsById, [id]),
  })
}

interface MoveMaskRefsParams {
  set: MaskSetState
  order: string[]
}

function moveMaskRefsAction(params: MoveMaskRefsParams): void {
  const { set, order } = params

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
}

function createMaskRefActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<MaskActions, 'addMaskRefs' | 'removeMaskRef' | 'moveMaskRefs' | 'dropMissingReferences'> {
  return {
    addMaskRefs: (items) => {
      addMaskRefsAction({ set, get, items })
    },
    removeMaskRef: (id) => {
      removeMaskRefAction({ set, get, id })
    },
    moveMaskRefs: (order) => {
      moveMaskRefsAction({ set, order })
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
