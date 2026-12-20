import { compact, isNil, keyBy, omit } from 'lodash-es'

import type { MaskBlending } from '@/core/mask/blending'
import { regionsFromCount } from '@/core/mask/regions'
import type { UploadItem } from '@/core/schemas/upload-item'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import {
  discardMaskFiles,
  emptyMaskDoc,
  maskModeFromDoc,
  maskRefIdsOf,
  maskRegionsOf,
} from './mask-doc'
import { restoreMaskPrompt } from './mask-drop-missing'
import {
  maskPromptUserText,
  resetMaskPromptLines,
  startMaskPrompt,
  stripMaskPromptLines,
} from './mask-prompt'
import { type ApplyMaskSetParams, maskSetPatch } from './mask-set'
import type { MaskActions, MaskGetState, MaskSetState, RestoreMaskParams } from './mask-store-types'
import { currentImagePreset } from './preset'

interface RestoreMaskActionParams {
  set: MaskSetState
  get: MaskGetState
  params: RestoreMaskParams
}

function restoreMaskAction(action: RestoreMaskActionParams): void {
  const { set, get, params } = action
  const { doc, primaryImageId, sourceRecordId, prompt, masks, uploads } = params
  const preset = currentImagePreset(get().presetId)
  const uploadsById = keyBy(uploads, 'id')

  const restored = restoreMaskPrompt({
    preset,
    doc,
    uploads: uploadsById,
    fetched: uploadsById,
    prompt,
  })

  const maskMode = maskModeFromDoc({
    preset,
    doc: restored.maskDoc,
    feather: params.maskMode?.feather,
  })

  resetMaskPromptLines()
  useMaskRefsStore.setState({ items: [] })
  discardMaskFiles(get().maskDoc)
  useMaskRegionsStore.setState({ regions: maskRegionsOf(restored.maskDoc) })

  set({
    maskPrimaryImageId: primaryImageId,
    maskSourceRecordId: sourceRecordId,
    maskDoc: restored.maskDoc,
    maskMode,
    masks: [...masks],
    maskSavedPrompt: maskPromptUserText({
      preset,
      doc: restored.maskDoc,
      uploads: uploadsById,
      prompt: restored.prompt,
    }),
    uploadsById,
    prompt: restored.prompt,
    references: [],
  })
}

interface SetMaskPrimaryActionParams {
  set: MaskSetState
  get: MaskGetState
  item: UploadItem
  sourceRecordId?: string
}

function setMaskPrimaryAction(action: SetMaskPrimaryActionParams): void {
  const { set, get, item, sourceRecordId } = action
  const previous = get()

  if (previous.maskPrimaryImageId === item.id) {
    return
  }

  const preset = currentImagePreset(previous.presetId)
  const uploadsById = keyBy([item], 'id')
  const doc = emptyMaskDoc(item.id, item.refVersionId ?? null)
  const userText = previous.maskSavedPrompt ?? stripMaskPromptLines(previous.prompt)

  useMaskRefsStore.setState({ items: [] })
  useMaskRegionsStore.setState({ regions: regionsFromCount(1) })
  discardMaskFiles(previous.maskDoc)

  set({
    maskPrimaryImageId: item.id,
    maskSourceRecordId: sourceRecordId ?? null,
    maskDoc: doc,
    maskMode: undefined,
    masks: [],
    maskSavedPrompt: userText,
    uploadsById,
    prompt: startMaskPrompt({ preset, doc, uploads: uploadsById, userText }),
    references: [],
  })
}

interface MaskActionParams {
  set: MaskSetState
  get: MaskGetState
}

function detachMaskAction(action: MaskActionParams): void {
  const { set, get } = action
  const previous = get()

  const maskUploadIds = compact([previous.maskPrimaryImageId, ...maskRefIdsOf(previous.maskDoc)])

  const userText = previous.maskSavedPrompt ?? stripMaskPromptLines(previous.prompt)

  resetMaskPromptLines()
  useMaskRefsStore.setState({ items: [] })
  useMaskRegionsStore.setState({ regions: regionsFromCount(1) })

  set({
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    maskMode: undefined,
    masks: [],
    maskSavedPrompt: null,
    prompt: userText,
    uploadsById: omit(previous.uploadsById, maskUploadIds),
  })
}

function clearMaskAction(action: MaskActionParams): void {
  const { get } = action

  discardMaskFiles(get().maskDoc)
  detachMaskAction(action)
}

interface SetMasksActionParams extends MaskActionParams {
  params: ApplyMaskSetParams
}

function setMasksAction(action: SetMasksActionParams): void {
  const { set, get, params } = action
  const { regions, ...patch } = maskSetPatch(get(), params)

  set(patch)
  useMaskRegionsStore.setState({ regions })
}

interface SetMaskBlendingParams {
  set: MaskSetState
  get: MaskGetState
  blending: MaskBlending
}

function setMaskBlendingAction(params: SetMaskBlendingParams): void {
  const { set, get, blending } = params
  const previous = get()

  if (isNil(previous.maskDoc)) {
    return
  }

  const preset = currentImagePreset(previous.presetId)
  const maskDoc = { ...previous.maskDoc, blending }

  set({
    maskDoc,
    maskMode: maskModeFromDoc({ preset, doc: maskDoc, feather: previous.maskMode?.feather }),
  })
}

interface RetargetMaskPrimaryActionParams {
  set: MaskSetState
  get: MaskGetState
  item: UploadItem
  sourceRecordId?: string
}

function retargetMaskPrimaryAction(action: RetargetMaskPrimaryActionParams): void {
  const { set, get, item, sourceRecordId } = action
  const previous = get()
  const doc = previous.maskDoc
  const previousId = previous.maskPrimaryImageId

  if (isNil(doc) || isNil(previousId) || previousId === item.id) {
    return
  }

  const uploadsById = omit(previous.uploadsById, previousId)

  set({
    maskPrimaryImageId: item.id,
    maskSourceRecordId: sourceRecordId ?? previous.maskSourceRecordId ?? null,
    maskDoc: { ...doc, primaryImageId: item.id, primaryVersionId: item.refVersionId ?? null },
    uploadsById: { ...uploadsById, [item.id]: item },
  })
}

export function createMaskDraftActions(
  set: MaskSetState,
  get: MaskGetState,
): Pick<
  MaskActions,
  | 'setMaskPrimary'
  | 'retargetMaskPrimary'
  | 'restoreMask'
  | 'detachMask'
  | 'clearMask'
  | 'setMasks'
  | 'setMaskBlending'
> {
  return {
    restoreMask: (params) => {
      restoreMaskAction({ set, get, params })
    },
    setMaskPrimary: (item, sourceRecordId) => {
      setMaskPrimaryAction({ set, get, item, sourceRecordId })
    },
    retargetMaskPrimary: (item, sourceRecordId) => {
      retargetMaskPrimaryAction({ set, get, item, sourceRecordId })
    },
    detachMask: () => {
      detachMaskAction({ set, get })
    },
    clearMask: () => {
      clearMaskAction({ set, get })
    },
    setMasks: (params) => {
      setMasksAction({ set, get, params })
    },
    setMaskBlending: (blending) => {
      setMaskBlendingAction({ set, get, blending })
    },
  }
}
