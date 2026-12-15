'use client'

import { isNil } from 'lodash-es'
import { toast } from 'sonner'

import type { UploadsById } from '@/core/api/uploads'
import { type MaskDoc, maskRefUsages } from '@/core/mask/areas'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageMaskMode } from '@/core/schemas/image-record'
import { syncMaskRegionCount } from '@/features/shared/mask-regions-store'

import { discardMaskFiles, docRemovingRef, maskModeFromDoc } from './mask-doc'
import { refreshMaskPrompt, rewriteMaskDocRefs, syncMaskDocPrompt } from './mask-prompt'
import { currentImagePreset } from './preset'

interface MaskDropState {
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

type MaskDropSet = (partial: Partial<MaskDropState>) => void

type MaskDropGet = () => MaskDropState

interface MaskClearState {
  references: string[]
  maskPrimaryImageId: null
  maskSourceRecordId: null
  maskDoc: null
  maskMode: undefined
  masks: string[]
  maskSavedPrompt: null
  prompt?: string
}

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
  maskMode: ImageMaskMode | undefined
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
    discardMaskFiles(previous.maskDoc)
    syncMaskRegionCount(1)

    const cleared: MaskClearState = {
      references,
      maskPrimaryImageId: null,
      maskSourceRecordId: null,
      maskDoc: null,
      maskMode: undefined,
      masks: [],
      maskSavedPrompt: null,
    }

    if (!isNil(previous.maskSavedPrompt)) {
      cleared.prompt = previous.maskSavedPrompt
    }

    set(cleared)
    toast('Reference removed')

    return
  }

  let maskDoc: MaskDoc | null = null

  if (!isNil(previous.maskDoc)) {
    const oldDoc = previous.maskDoc
    let current = oldDoc

    for (const usage of maskRefUsages(current)) {
      if (missing.has(usage.refId)) {
        current = docRemovingRef(current, usage.refId)
      }
    }

    maskDoc = rewriteMaskDocRefs({
      preset: currentImagePreset(previous.presetId),
      oldDoc,
      newDoc: current,
    })
  }

  const hasChange = references.length !== previous.references.length || maskDoc !== previous.maskDoc

  if (!hasChange) {
    return
  }

  const refreshed = refreshedMaskFields({ previous, maskDoc })

  set({ references, maskDoc, prompt: refreshed.prompt, maskMode: refreshed.maskMode })
  toast('Reference removed')
}
