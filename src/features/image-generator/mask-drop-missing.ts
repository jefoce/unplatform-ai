'use client'

import { compact, isNil, omit } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadsById } from '@/core/api/uploads'
import { type MaskDoc, maskRefUsages } from '@/core/mask/areas'
import { regionsFromCount } from '@/core/mask/regions'
import type { ImagePreset } from '@/core/presets/image/types'
import type { StoredImageMaskMode } from '@/core/schemas/image-record'
import { useMaskRefsStore } from '@/features/shared/mask-refs-store'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import {
  discardMaskFiles,
  docRemovingRef,
  maskModeFromDoc,
  maskRefIdsOf,
  maskRegionsOf,
} from './mask-doc'
import {
  refreshMaskPrompt,
  resetMaskPromptLines,
  rewriteMaskDocRefs,
  stripMaskPromptLines,
  syncMaskDocPrompt,
} from './mask-prompt'
import { currentImagePreset } from './preset'

interface MaskDropState {
  presetId: string
  prompt: string
  references: string[]
  maskPrimaryImageId: string | null
  maskSourceRecordId?: string | null
  maskDoc: MaskDoc | null
  maskMode?: StoredImageMaskMode
  masks: string[]
  maskSavedPrompt: string | null
  uploadsById: UploadsById
}

type MaskDropSet = (partial: Partial<MaskDropState>) => void

type MaskDropGet = () => MaskDropState

interface DropMissingReferencesParams {
  set: MaskDropSet
  get: MaskDropGet
  ids: string[]
}

interface RestoreMaskPromptParams {
  preset: ImagePreset
  doc: MaskDoc
  uploads: UploadsById
  fetched: UploadsById
  prompt: string
}

interface RestoreMaskPromptResult {
  maskDoc: MaskDoc
  prompt: string
}

/**
 * Syncs the restored prompt into the doc.
 * Drops refs missing from the fetched uploads and rewrites the rest.
 */
export function restoreMaskPrompt(params: RestoreMaskPromptParams): RestoreMaskPromptResult {
  const { preset, doc, uploads, fetched, prompt } = params
  const syncedDoc = syncMaskDocPrompt({ preset, doc, uploads, prompt })
  let nextDoc = syncedDoc

  for (const usage of maskRefUsages(syncedDoc)) {
    if (isNil(fetched[usage.refId])) {
      nextDoc = docRemovingRef(nextDoc, usage.refId)
    }
  }

  if (nextDoc === syncedDoc) {
    return { maskDoc: syncedDoc, prompt }
  }

  const maskDoc = rewriteMaskDocRefs({ preset, oldDoc: syncedDoc, newDoc: nextDoc })
  const nextPrompt = refreshMaskPrompt({ preset, doc: maskDoc, uploads, currentPrompt: prompt })

  return { maskDoc, prompt: nextPrompt }
}

interface RefreshedMaskFieldsParams {
  previous: MaskDropState
  maskDoc: MaskDoc | null
}

interface RefreshedMaskFields {
  prompt: string
  maskMode: StoredImageMaskMode | undefined
}

function refreshedMaskFields(params: RefreshedMaskFieldsParams): RefreshedMaskFields {
  const { previous, maskDoc } = params

  if (isNil(maskDoc)) {
    return { prompt: previous.prompt, maskMode: previous.maskMode }
  }

  const preset = currentImagePreset(previous.presetId)

  return {
    prompt: refreshMaskPrompt({
      preset,
      doc: maskDoc,
      uploads: previous.uploadsById,
      currentPrompt: previous.prompt,
    }),
    maskMode: maskModeFromDoc({ preset, doc: maskDoc, feather: previous.maskMode?.feather }),
  }
}

interface MissingPrimaryParams {
  set: MaskDropSet
  previous: MaskDropState
  references: string[]
  ids: string[]
}

function clearMissingPrimary(params: MissingPrimaryParams): void {
  const { set, previous, references, ids } = params

  const maskUploadIds = compact([
    previous.maskPrimaryImageId,
    ...maskRefIdsOf(previous.maskDoc),
    ...ids,
  ])

  discardMaskFiles(previous.maskDoc)
  resetMaskPromptLines()
  useMaskRefsStore.setState({ items: [] })
  useMaskRegionsStore.setState({ regions: regionsFromCount(1) })

  set({
    references,
    maskPrimaryImageId: null,
    maskSourceRecordId: null,
    maskDoc: null,
    maskMode: undefined,
    masks: [],
    maskSavedPrompt: null,
    uploadsById: omit(previous.uploadsById, maskUploadIds),
    prompt: previous.maskSavedPrompt ?? stripMaskPromptLines(previous.prompt),
  })

  toast('Reference removed')
}

interface DocWithoutRefsParams {
  doc: MaskDoc
  missing: Set<string>
  preset: ImagePreset
}

function docWithoutMissingRefs(params: DocWithoutRefsParams): MaskDoc {
  const { doc, missing, preset } = params
  let current = doc

  for (const usage of maskRefUsages(current)) {
    if (missing.has(usage.refId)) {
      current = docRemovingRef(current, usage.refId)
    }
  }

  return rewriteMaskDocRefs({ preset, oldDoc: doc, newDoc: current })
}

/**
 * Drops missing uploads from the refs and from the mask document.
 */
export function dropMissingMaskReferences(params: DropMissingReferencesParams): void {
  const { set, get, ids } = params
  const missing = new Set(ids)
  const previous = get()

  const references = previous.references.filter((reference) => {
    return !missing.has(reference)
  })

  const isPrimaryMissing =
    !isNil(previous.maskPrimaryImageId) && missing.has(previous.maskPrimaryImageId)

  if (isPrimaryMissing) {
    clearMissingPrimary({ set, previous, references, ids })

    return
  }

  let maskDoc: MaskDoc | null = null

  if (!isNil(previous.maskDoc)) {
    maskDoc = docWithoutMissingRefs({
      doc: previous.maskDoc,
      missing,
      preset: currentImagePreset(previous.presetId),
    })
  }

  const uploadsById = omit(previous.uploadsById, ids)

  const hasUploadChange = ids.some((id) => {
    return id in previous.uploadsById
  })

  const hasChange =
    references.length !== previous.references.length ||
    maskDoc !== previous.maskDoc ||
    hasUploadChange

  if (!hasChange) {
    return
  }

  const refreshed = refreshedMaskFields({ previous, maskDoc })

  for (const id of ids) {
    useMaskRefsStore.getState().remove(id)
  }

  if (!isNil(maskDoc)) {
    useMaskRegionsStore.setState({ regions: maskRegionsOf(maskDoc) })
  }

  set({
    references,
    maskDoc,
    prompt: refreshed.prompt,
    maskMode: refreshed.maskMode,
    uploadsById,
  })

  toast('Reference removed')
}
