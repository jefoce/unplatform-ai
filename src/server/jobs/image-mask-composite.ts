import 'server-only'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { ImageRecord } from '@/core/schemas/image-record'

import { pngDataUrlToBuffer } from '../masks/files'
import { maskAreaSources } from '../tools/mask/area-sources'
import { compositeGuideResult, compositeMaskResult } from '../tools/mask/composite'
import { appendMaskResultVersion } from '../tools/mask/generated'
import { prefillSource } from '../tools/mask/prefill'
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

interface MaskPng {
  png: Buffer
}

interface CompositeForParams {
  record: ImageRecord
  bytes: Buffer
  primaryId: string
  sourceFile: string
  masks: readonly MaskPng[]
  featherPx: number
}

/**
 * Guide results blend onto the prefilled source inside the areas only.
 */
async function compositeFor(params: CompositeForParams): Promise<Buffer> {
  const { record, bytes, primaryId, sourceFile, masks, featherPx } = params

  if (record.input.maskMode?.transport !== 'guide') {
    return compositeMaskResult({ sourceFile, result: bytes, masks, featherPx })
  }

  const referenceIds = [primaryId, ...(record.input.maskRefIds ?? [])]

  const sources = await maskAreaSources({
    input: record.input,
    referenceIds,
    isRefFileNeeded: true,
  })

  const prefilled = await prefillSource({
    sourceFile,
    areas: sources.map((source) => {
      return { png: source.png, refFile: source.refFile }
    }),
  })

  return compositeGuideResult({ source: prefilled, result: bytes, masks })
}

/**
 * Composites a masked result and records the edit on the source card.
 */
export async function maskComposite(
  params: MaskCompositeParams,
): Promise<MaskCompositeResult | null> {
  const { record, index, bytes } = params
  const maskMode = record.input.maskMode
  const primaryId = record.input.maskPrimaryImageId
  const maskUrls = record.input.masks ?? []

  if (isNil(maskMode) || isNil(primaryId) || maskUrls.length === 0) {
    return null
  }

  const source = await resolveUploadSource(primaryId)

  const masks = maskUrls.map((dataUrl) => {
    return { png: pngDataUrlToBuffer(dataUrl) }
  })

  const composite = await compositeFor({
    record,
    bytes,
    primaryId,
    sourceFile: source.file,
    masks,
    featherPx: maskMode.feather ?? 0,
  })

  if (index === 0 && isNonEmptyString(record.input.maskSourceRecordId)) {
    await appendMaskResultVersion({
      recordId: record.input.maskSourceRecordId,
      uploadId: primaryId,
      composite,
      full: bytes,
      masks: masks.map((mask) => {
        return mask.png
      }),
    })
  }

  return { bytes: composite, mediaType: 'image/png' }
}
