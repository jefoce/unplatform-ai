import { compact, isNil, keyBy, pick } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskAreaRect, MaskAreaShape, MaskDoc } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import type { ImageMaskMode, StoredImageMaskMode } from '@/core/schemas/image-record'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import {
  docWithFiles,
  emptyMaskDoc,
  maskModeFromDoc,
  maskRefIdsOf,
  maskRegionsOf,
} from './mask-doc'
import { refreshMaskPrompt } from './mask-prompt'
import { currentImagePreset } from './preset'

export interface ApplyMaskSetParams {
  masks: string[]
  files: string[]
  rects?: readonly (MaskAreaRect | null)[]
  shapes?: readonly MaskAreaShape[]
  prompts?: readonly (string | undefined)[]
  regions?: readonly MaskRegion[]
  refs?: readonly MaskEditorRef[]
}

interface MaskSetSource {
  presetId: string
  prompt: string
  references: string[]
  maskPrimaryImageId: string | null
  maskDoc: MaskDoc | null
  maskMode?: StoredImageMaskMode
  uploadsById: UploadsById
}

export interface MaskSetPatch {
  maskDoc: MaskDoc
  maskMode: ImageMaskMode
  masks: string[]
  uploadsById: UploadsById
  prompt: string
  regions: MaskRegion[]
}

/**
 * One store patch for a committed apply. Refs and texts land with the masks.
 */
export function maskSetPatch(source: MaskSetSource, params: ApplyMaskSetParams): MaskSetPatch {
  const { masks, files, rects, shapes, prompts, regions: nextRegions, refs } = params
  const preset = currentImagePreset(source.presetId)
  const regions = nextRegions ?? useMaskRegionsStore.getState().regions
  const base = source.maskDoc ?? emptyMaskDoc(source.maskPrimaryImageId ?? '')

  const doc = docWithFiles({
    doc: base,
    files,
    regions,
    rects,
    shapes,
    prompts,
    refs,
    hasEditorRegions: !isNil(nextRegions),
  })

  const refUploads = keyBy(
    (refs ?? []).map((ref) => {
      return ref.upload
    }),
    'id',
  )

  const keepIds = compact([source.maskPrimaryImageId, ...source.references, ...maskRefIdsOf(doc)])
  const uploads = pick({ ...source.uploadsById, ...refUploads }, keepIds)
  const maskMode = maskModeFromDoc({ preset, doc, feather: source.maskMode?.feather })

  return {
    maskDoc: doc,
    maskMode,
    masks: [...masks],
    uploadsById: uploads,
    prompt: refreshMaskPrompt({ preset, doc, uploads, currentPrompt: source.prompt }),
    regions: maskRegionsOf(doc),
  }
}
