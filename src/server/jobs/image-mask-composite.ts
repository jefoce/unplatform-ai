import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { maskTransportForPreset } from '@/core/mask/images'
import type { ImageRecord } from '@/core/schemas/image-record'
import { validateMaskInput } from '@/core/validation/mask'

import { pngDataUrlToBuffer } from '../masks/files'
import { findImagePresetAny } from '../services/model-catalog'
import { compositeMaskResult } from '../tools/mask/composite'
import { appendMaskResultVersion } from '../tools/mask/generated'
import { resolveUploadSource } from '../tools/source'

interface MaskCompositeParams {
  record: ImageRecord
  index: number
  bytes: Buffer
}

export interface MaskCompositeResult {
  bytes: Buffer
  mediaType: 'image/png'
}

/**
 * Source version the mask was applied to, null for an unversioned primary.
 */
function sourceVersionIdOf(record: ImageRecord): string | null {
  if (isNonEmptyString(record.attachedTo?.versionId)) {
    return record.attachedTo.versionId
  }

  return record.input.maskDoc?.primaryVersionId ?? null
}

interface MaskPng {
  png: Buffer
}

interface CompositeForParams {
  record: ImageRecord
  bytes: Buffer
  sourceFile: string
  masks: readonly MaskPng[]
  featherPx: number
}

export async function compositeFor(params: CompositeForParams): Promise<Buffer> {
  const { record, bytes, sourceFile, masks, featherPx } = params
  const preset = await findImagePresetAny(record.input.presetId)

  if (isNil(preset)) {
    throw new Error(`Mask model ${record.input.presetId} is not available`)
  }

  const areaCount = record.input.maskMode?.regions.length ?? 0
  const transport = maskTransportForPreset(preset, areaCount)

  if (transport === 'guide') {
    // The guide model returns the whole image. Show it as is, no composite.
    return bytes
  }

  return compositeMaskResult({ sourceFile, result: bytes, masks, featherPx })
}

/**
 * Composites a masked result and records the edit on the source card.
 */
export async function maskComposite(
  params: MaskCompositeParams,
): Promise<MaskCompositeResult | null> {
  const { record, bytes } = params
  const maskMode = record.input.maskMode
  const primaryId = record.input.maskPrimaryImageId
  const maskUrls = record.input.masks ?? []

  if (isNil(maskMode) || isNil(primaryId) || maskUrls.length === 0) {
    return null
  }

  const preset = await findImagePresetAny(record.input.presetId)

  if (isNil(preset)) {
    throw new Error(`Mask model ${record.input.presetId} is not available`)
  }

  const problem = validateMaskInput({ preset, input: record.input })

  if (!isNil(problem)) {
    throw new Error(problem)
  }

  const source = await resolveUploadSource(primaryId)

  const masks = maskUrls.map((dataUrl) => {
    return { png: pngDataUrlToBuffer(dataUrl) }
  })

  const composite = await compositeFor({
    record,
    bytes,
    sourceFile: source.file,
    masks,
    featherPx: maskMode.feather ?? 0,
  })

  if (isNonEmptyString(record.input.maskSourceRecordId)) {
    await appendMaskResultVersion({
      recordId: record.input.maskSourceRecordId,
      uploadId: primaryId,
      generationId: record.id,
      sourceVersionId: sourceVersionIdOf(record),
      composite,
      full: bytes,
      masks: masks.map((mask) => {
        return mask.png
      }),
    })
  }

  return { bytes: composite, mediaType: 'image/png' }
}
