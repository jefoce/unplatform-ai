import 'server-only'

import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { knownMaskFrame } from '@/core/mask/frame'
import type { ImageRecord, MaskDebug } from '@/core/schemas/image-record'
import { validateMaskInput } from '@/core/validation/mask'

import { findImagePresetAny } from '../catalog/model-catalog'
import { pngDataUrlToBuffer } from '../mask-files'
import sharp, { sharpQueue } from '../media/sharp'
import { IMAGES_DIR, STORAGE_ROOT, toPosixRef } from '../paths'
import { MASK_FRAMING_MESSAGE, MaskAlignmentError } from '../tools/mask/align-guard'
import { compositeMaskResult } from '../tools/mask/composite'
import { appendMaskFailureVersion, appendMaskResultVersion } from '../tools/mask/generated'
import type { FinalMaskDebug } from '../tools/mask/post-process'
import { resolveRefVersion } from '../tools/source'
import { resolveUploadSource } from '../uploads/upload-source'
import { updateImage } from './image-record'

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
  onMaskDebug?: (debug: FinalMaskDebug) => void
}

export async function compositeFor(params: CompositeForParams): Promise<Buffer> {
  const { record, bytes, sourceFile, masks, featherPx, onMaskDebug } = params
  const preset = await findImagePresetAny(record.input.presetId)

  if (isNil(preset)) {
    throw new Error(`Mask model ${record.input.presetId} is not available`)
  }

  if (isEmpty(masks)) {
    return bytes
  }

  // Every transport pastes only inside the mask, so the frame must map back
  // exactly. The guard checks the shared ring on full-frame composites.
  return compositeMaskResult({
    sourceFile,
    result: bytes,
    masks,
    featherPx,
    isGuide: record.input.maskMode?.transport === 'guide',
    frame: knownMaskFrame(record.input.maskFrame),
    aspect: record.input.aspectRatio,
    guard: true,
    onMaskDebug,
  })
}

interface SaveMaskDebugParams {
  record: ImageRecord
  debug: FinalMaskDebug
  width: number
  height: number
}

/**
 * Writes the final region and alpha as small PNGs next to the generation
 * record and stores the composite numbers on it.
 */
async function saveMaskDebug(params: SaveMaskDebugParams): Promise<void> {
  const { record, debug, width, height } = params
  const regionFile = path.join(IMAGES_DIR, `${record.id}-mask-region.png`)
  const alphaFile = path.join(IMAGES_DIR, `${record.id}-mask-alpha.png`)
  const size = { width: 256, height: 256, fit: 'inside' as const }

  await sharpQueue.run(() => {
    return sharp(Buffer.from(debug.region), { raw: { width, height, channels: 1 } })
      .resize(size)
      .png()
      .toFile(regionFile)
  })

  await sharpQueue.run(() => {
    return sharp(Buffer.from(debug.alpha), { raw: { width, height, channels: 1 } })
      .resize(size)
      .png()
      .toFile(alphaFile)
  })

  const maskDebug: MaskDebug = {
    marginPx: debug.marginPx,
    grownPx: debug.grownPx,
    fallbacks: debug.fallbacks,
    featherPx: debug.featherPx,
    regionFile: toPosixRef(path.relative(STORAGE_ROOT, regionFile)),
    alphaFile: toPosixRef(path.relative(STORAGE_ROOT, alphaFile)),
  }

  await updateImage(record.id, (current) => {
    return { ...current, maskDebug }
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

interface AlignmentFailureParams {
  record: ImageRecord
  primaryId: string
  source: MaskSource
  bytes: Buffer
}

/**
 * Records the failed mask edit on the source card, keeping the full output.
 */
async function recordAlignmentFailure(params: AlignmentFailureParams): Promise<void> {
  const { record, primaryId, source, bytes } = params

  if (!isNonEmptyString(record.input.maskSourceRecordId)) {
    return
  }

  await appendMaskFailureVersion({
    recordId: record.input.maskSourceRecordId,
    uploadId: primaryId,
    generationId: record.id,
    sourceVersionId: sourceVersionIdOf(record),
    fullOutput: bytes,
    frame: knownMaskFrame(record.input.maskFrame),
    width: source.width,
    height: source.height,
    error: MASK_FRAMING_MESSAGE,
  })
}

interface MaskPng {
  png: Buffer
}

interface CompositeOrNullParams {
  record: ImageRecord
  bytes: Buffer
  source: MaskSource
  masks: readonly MaskPng[]
  onMaskDebug?: (debug: FinalMaskDebug) => void
}

/**
 * Runs the composite, or records the failed edit when the guard rejects it.
 */
async function compositeOrNull(params: CompositeOrNullParams): Promise<Buffer | null> {
  const { record, bytes, source, masks, onMaskDebug } = params

  try {
    return await compositeFor({
      record,
      bytes,
      sourceFile: source.file,
      masks,
      featherPx: record.input.maskMode?.feather ?? 0,
      onMaskDebug,
    })
  } catch (error) {
    if (!(error instanceof MaskAlignmentError)) {
      throw error
    }

    await recordAlignmentFailure({
      record,
      primaryId: record.input.maskPrimaryImageId ?? '',
      source,
      bytes,
    })
  }

  return null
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

  if (isNil(maskMode) || isNil(primaryId) || isEmpty(maskUrls)) {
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

  let debug: FinalMaskDebug | null = null

  const composite = await compositeOrNull({
    record,
    bytes,
    source,
    masks,
    onMaskDebug: (snapshot) => {
      debug = snapshot
    },
  })

  if (isNil(composite)) {
    return null
  }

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
      frame: knownMaskFrame(record.input.maskFrame),
      width: source.width,
      height: source.height,
    })
  }

  if (!isNil(debug)) {
    await saveMaskDebug({ record, debug, width: source.width, height: source.height })
  }

  return { bytes: composite, mediaType: 'image/png' }
}
