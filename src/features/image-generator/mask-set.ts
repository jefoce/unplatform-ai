import { isNil, keyBy } from 'lodash-es'

import type { UploadsById } from '@/core/api/uploads'
import type { MaskAreaRect, MaskAreaShape, MaskDoc } from '@/core/mask/areas'
import type { MaskRegion } from '@/core/mask/regions'
import type { MaskEditorRef } from '@/features/shared/mask-editor-request'
import { useMaskRegionsStore } from '@/features/shared/mask-regions-store'

import { docWithFiles, emptyMaskDoc } from './mask-doc'
import { refreshMaskPrompt } from './mask-prompt'
import { currentImagePreset } from './preset'

export interface ApplyMaskSetParams {
  masks: string[]
  files: string[]
  rects?: readonly (MaskAreaRect | null)[]
  shapes?: readonly MaskAreaShape[]
  prompts?: readonly string[]
  regions?: readonly MaskRegion[]
  refs?: readonly MaskEditorRef[]
}

interface MaskSetSource {
  presetId: string
  prompt: string
  maskPrimaryImageId: string | null
  maskDoc: MaskDoc | null
  uploadsById: UploadsById
}

export interface MaskSetPatch {
  maskDoc: MaskDoc
  masks: string[]
  uploadsById: UploadsById
  references?: string[]
  prompt: string
}

/**
 * One store patch for a committed apply. Refs and texts land with the masks.
 */
export function maskSetPatch(source: MaskSetSource, params: ApplyMaskSetParams): MaskSetPatch {
  const { masks, files, rects, shapes, prompts, regions: nextRegions, refs } = params
  const preset = currentImagePreset(source.presetId)
  const regions = nextRegions ?? useMaskRegionsStore.getState().regions
  const base = source.maskDoc ?? emptyMaskDoc(source.maskPrimaryImageId ?? '')
  const doc = docWithFiles({ doc: base, files, regions, rects, shapes, prompts, refs })

  const refUploads = keyBy(
    (refs ?? []).map((ref) => {
      return ref.upload
    }),
    'id',
  )

  const uploads = { ...source.uploadsById, ...refUploads }

  const patch: MaskSetPatch = {
    maskDoc: doc,
    masks: [...masks],
    uploadsById: uploads,
    prompt: refreshMaskPrompt({ preset, doc, uploads, currentPrompt: source.prompt }),
  }

  if (!isNil(refs)) {
    patch.references = refs.map((ref) => {
      return ref.id
    })
  }

  return patch
}
