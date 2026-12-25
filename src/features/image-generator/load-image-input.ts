import { isNil, keyBy } from 'lodash-es'

import type { MaskDoc } from '@/core/mask/areas'
import type { ReuseImageResult } from '@/core/presets/model-successors'
import { type ImageGenerationInput, knownImageMaskMode } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { useImageGeneratorStore } from './store'

interface RestoreMaskStateParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  doc: MaskDoc | null
  fallbackSourceRecordId?: string | null
}

function restoreMaskState(params: RestoreMaskStateParams): void {
  const { input, uploads, doc, fallbackSourceRecordId = null } = params
  const primaryImageId = input.maskPrimaryImageId ?? null
  const store = useImageGeneratorStore.getState()

  if (isNil(doc) || isNil(primaryImageId)) {
    // A stale mask must not keep the bar in mask mode when the record has none.
    // clearMask can restore the old mask prompt, so the reused prompt wins after it.
    store.clearMask()
    store.setPrompt(input.prompt)
    useImageGeneratorStore.setState({ uploadsById: keyBy(uploads, 'id') })

    return
  }

  store.restoreMask({
    doc,
    primaryImageId,
    sourceRecordId: input.maskSourceRecordId ?? fallbackSourceRecordId,
    prompt: input.prompt,
    masks: input.masks ?? [],
    uploads,
    maskMode: knownImageMaskMode(input.maskMode),
  })
}

interface RestoreReuseMaskParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  sourceRecordId: string | null
}

function restoreReuseMask(params: RestoreReuseMaskParams): void {
  const { input, uploads, sourceRecordId } = params

  restoreMaskState({
    input,
    uploads,
    doc: input.maskDoc ?? null,
    fallbackSourceRecordId: sourceRecordId,
  })
}

interface RestoreEditMaskParams {
  input: ImageGenerationInput
  uploads: UploadItem[]
  parentVersionId: string
}

function restoreEditMask(params: RestoreEditMaskParams): void {
  const { input, uploads, parentVersionId } = params
  const maskDoc = input.maskDoc ?? null

  if (isNil(maskDoc)) {
    restoreMaskState({ input, uploads, doc: null })

    return
  }

  restoreMaskState({ input, uploads, doc: { ...maskDoc, primaryVersionId: parentVersionId } })
}

interface LoadImageInputParams {
  input: ImageGenerationInput

  /** Model and options after the reuse rules, which may name a successor. */
  resolved: ReuseImageResult
  uploads: UploadItem[]
  sourceRecordId: string | null

  /** Set to edit the mask of this version instead of reusing the input as it was. */
  maskVersionId: string | null
}

/**
 * Replaces the image draft with one saved input, in one synchronous step.
 * Everything that waits belongs to the caller.
 */
export function loadImageInput(params: LoadImageInputParams): void {
  const { input, resolved, uploads, sourceRecordId, maskVersionId } = params
  const store = useImageGeneratorStore.getState()

  store.setPreset(resolved.presetId)
  store.setPrompt(input.prompt)
  store.setCount(input.count)
  store.setAspectRatio(resolved.options.aspectRatio)
  store.setResolution(resolved.options.resolution)
  store.setQuality(resolved.options.quality)
  store.setBackground(resolved.options.background)
  store.setComplexity(resolved.options.complexity)
  store.setSeed(input.seed)
  store.setLocal(input.local)

  store.replaceReferences(
    uploads.filter((upload) => {
      return input.references.includes(upload.id)
    }),
  )

  if (isNil(maskVersionId)) {
    restoreReuseMask({ input, uploads, sourceRecordId })

    return
  }

  restoreEditMask({ input, uploads, parentVersionId: maskVersionId })
}
