import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { ImageRecord } from '@/core/schemas/image-record'
import { validateMaskInput } from '@/core/validation/mask'

import { pngDataUrlToBuffer } from '../masks/files'
import { findImagePresetAny } from '../services/model-catalog'
import { compositeMaskResult } from '../tools/mask/composite'
import { appendMaskResultVersion } from '../tools/mask/generated'
import { resolveRefVersion, resolveUploadSource } from '../tools/source'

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

  if (masks.length === 0) {
    return bytes
  }

  // Guide and native both paste only inside the mask, so the frame never moves.
  return compositeMaskResult({
    sourceFile,
    result: bytes,
    masks,
    featherPx,
    isGuide: record.input.maskMode?.transport === 'guide',
  })
}

interface MaskSource {
  file: string
  width: number
  height: number
}

interface MaskSourceParams {
  record: ImageRecord
  primaryId: string
}

/**
 * The version the mask was opened on, not the upload picked at open time.
 */
async function maskSourceFor(params: MaskSourceParams): Promise<MaskSource> {
  const { record, primaryId } = params
  const versionId = sourceVersionIdOf(record)
  const recordId = record.input.maskSourceRecordId

  if (isNonEmptyString(recordId) && isNonEmptyString(versionId)) {
    const version = await resolveRefVersion({
      ref: { id: recordId, versionId },
      kind: 'image',
    })

    return { file: version.file, width: version.width, height: version.height }
  }

  const upload = await resolveUploadSource(primaryId)

  return { file: upload.file, width: upload.width, height: upload.height }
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

  const source = await maskSourceFor({ record, primaryId })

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
      fullOutput: bytes,
      masks: masks.map((mask) => {
        return mask.png
      }),
      width: source.width,
      height: source.height,
    })
  }

  return { bytes: composite, mediaType: 'image/png' }
}
