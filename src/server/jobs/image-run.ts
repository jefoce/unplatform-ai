import 'server-only'

import { isNil, uniq } from 'lodash-es'

import { IMAGE_SUBMIT_PARALLEL, MAX_REQUEST_MB, REQUEST_RESERVE_MB } from '@/core/constants'
import { type MaskTransport, maskTransportFor } from '@/core/mask/transport'
import type { ReferencePlan } from '@/core/media/media-types'
import type { ImagePreset } from '@/core/presets/image/types'
import type { ImageGenerationInput, ImageRecord } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { graceDelayMs } from '@/core/submit-state'
import { MASK_COLOR_HEX, MASK_COLORS } from '@/core/tools/mask/masks'
import type { Dict } from '@/core/utility-types'

import { pngDataUrlToBuffer } from '../masks/files'
import type { EncodedImage } from '../media/image-cache'
import { encodeImages } from '../media/image-data-url'
import { missingPresetError, submitQueueKeyOf } from '../providers/custom/record-instance'
import { getImage, saveImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { secretsReady } from '../secrets'
import { getMaxRunning } from '../services/endpoint-health'
import { findImagePresetAny } from '../services/model-catalog'
import { createLimiter, type Limiter } from '../sync/limiter'
import { withLock } from '../sync/lock'
import { renderMaskGuide } from '../tools/mask/guide'
import { resolveUploadSource } from '../tools/source'
import { type CallOutcome, plannedCalls, type PreparedImage, submitCall } from './image-calls'
import { finishImage, saveOutcome } from './image-outputs'
import { recoverFailedSaving } from './image-reconcile'
import { failImage, updateImage } from './image-record'
import { isImageSubmitStopped, setImageSubmitStage } from './image-submit-queue'
import type { SubmitOutcome } from './submit-queue-factory'

interface EncodedReference {
  id: string
  dataUrl: string
}

const LIMIT_BYTES = MAX_REQUEST_MB * 1024 * 1024 - REQUEST_RESERVE_MB * 1024 * 1024

const openrouterLimiter = createLimiter('imageSubmitCalls', IMAGE_SUBMIT_PARALLEL)

/** Custom calls share one limiter per pack instance. */
function limiterFor(record: ImageRecord): Limiter {
  const key = submitQueueKeyOf(record)

  if (!key.startsWith('custom:')) {
    return openrouterLimiter
  }

  const instanceKey = key.slice('custom:'.length)

  return createLimiter(`imageSubmitCalls:${instanceKey}`, getMaxRunning(instanceKey))
}

/** Encodes references, then runs every planned call. Partial results are kept. */
export async function runImageSubmit(id: string, signal?: AbortSignal): Promise<SubmitOutcome> {
  await secretsReady()
  const record = await getImage(id)

  if (record?.status !== 'submitting') {
    return 'done'
  }

  if (record.submit?.stage === 'grace' && graceDelayMs(record.submit.notBefore) > 0) {
    return 'requeue'
  }

  try {
    const prepared = await beginSending(id)

    if (!prepared) {
      return 'done'
    }

    await sendAll(prepared, signal)
  } catch (error) {
    await failImage(id, error)
    await recoverFailedSaving(id)
  } finally {
    setImageSubmitStage(id, null)
  }

  return 'done'
}

function transportOf(input: ImageGenerationInput, preset: ImagePreset): MaskTransport {
  const { maskMax, maskTransport } = preset
  const areaCount = input.maskMode?.regions.length ?? 0

  return (
    input.maskMode?.transport ??
    maskTransportFor({ maskMax, apiTransport: maskTransport, areaCount })
  )
}

function referenceIdsOf(input: ImageGenerationInput, preset: ImagePreset): string[] {
  if (isNil(input.maskPrimaryImageId)) {
    return input.references
  }

  const extras = input.maskRefIds ?? []

  if (transportOf(input, preset) === 'guide') {
    // The guide takes one reference slot right after the source.
    const limit = Math.max(0, preset.referenceMax - 2)

    return uniq([input.maskPrimaryImageId, ...extras.slice(0, limit)])
  }

  return uniq([input.maskPrimaryImageId, ...extras])
}

function maskPngsOf(input: ImageGenerationInput): string[] {
  if (isNil(input.maskPrimaryImageId)) {
    return []
  }

  return input.masks ?? []
}

interface EncodedReference {
  id: string
  dataUrl: string
}

interface GuideReferenceParams {
  sourceFile: string
  masks: readonly string[]
}

async function guideReferenceFor(params: GuideReferenceParams): Promise<EncodedReference | null> {
  const { sourceFile, masks } = params

  if (masks.length === 0) {
    return null
  }

  const guide = await renderMaskGuide({
    sourceFile,
    masks: masks.map((dataUrl, index) => {
      return {
        png: pngDataUrlToBuffer(dataUrl),
        color: MASK_COLOR_HEX[MASK_COLORS[index] ?? 'accent'],
      }
    }),
  })

  return { id: 'mask-guide', dataUrl: `data:image/png;base64,${guide.toString('base64')}` }
}

function encodedReferencesFor(plan: ReferencePlan, media: Dict<EncodedImage>): EncodedReference[] {
  return plan.images.flatMap((image) => {
    const encoded = media[image.id]

    if (isNil(encoded)) {
      return []
    }

    return [{ id: image.id, dataUrl: encoded.url }]
  })
}

interface InsertGuideParams {
  references: EncodedReference[]
  primaryId: string
  masks: readonly string[]
}

async function insertGuideReference(params: InsertGuideParams): Promise<void> {
  const { references, primaryId, masks } = params
  const source = await resolveUploadSource(primaryId)
  const guide = await guideReferenceFor({ sourceFile: source.file, masks })

  if (isNil(guide)) {
    return
  }

  references.splice(1, 0, guide)
}

async function uploadsFor(referenceIds: readonly string[]): Promise<UploadItem[]> {
  const uploads = await Promise.all(
    referenceIds.map((referenceId) => {
      return getUpload(referenceId)
    }),
  )

  if (
    uploads.some((upload) => {
      return isNil(upload)
    })
  ) {
    throw new Error('A reference was removed before submit')
  }

  return uploads.filter((upload): upload is UploadItem => {
    return !isNil(upload)
  })
}

async function beginSending(id: string): Promise<PreparedImage | null> {
  return withLock(id, async () => {
    const record = await getImage(id)

    if (record?.status !== 'submitting' || record.submit?.stage !== 'grace') {
      return null
    }

    const preset = await findImagePresetAny(record.input.presetId)

    if (!preset) {
      throw missingPresetError(record)
    }

    const referenceIds = referenceIdsOf(record.input, preset)
    const masks = maskPngsOf(record.input)
    const transport = transportOf(record.input, preset)

    const present = await uploadsFor(referenceIds)

    const { plan, media } = await encodeImages({
      uploads: present,
      preset,
      budgetBytes: LIMIT_BYTES,
    })

    const references = encodedReferencesFor(plan, media)

    const primaryId = record.input.maskPrimaryImageId

    if (transport === 'guide' && !isNil(primaryId)) {
      await insertGuideReference({ references, primaryId, masks })
    }

    const hasReferences = referenceIds.length > 0

    let saved = record

    if (hasReferences) {
      saved = await saveImage({
        ...record,
        submit: { ...record.submit, stage: 'uploading', progress: 100 },
      })
    }

    let nativeMasks: string[] = []

    if (transport !== 'guide') {
      nativeMasks = masks
    }

    return { record: saved, preset, references, masks: nativeMasks }
  })
}

async function sendAll(prepared: PreparedImage, signal?: AbortSignal): Promise<void> {
  const { record } = prepared

  throwIfStopped(signal)
  setImageSubmitStage(record.id, 'sending')

  const marked = await updateImage(record.id, (current) => {
    if (current.status !== 'submitting') {
      return null
    }

    const stage = current.submit?.stage

    if (stage !== 'uploading' && stage !== 'grace') {
      return null
    }

    return { ...current, submit: { ...current.submit, stage: 'sending' } }
  })

  if (!marked) {
    const restoreStage = record.submit?.stage === 'uploading' ? 'uploading' : null

    setImageSubmitStage(record.id, restoreStage)

    return
  }

  const writing = await updateImage(record.id, (current) => {
    if (current.status !== 'submitting') {
      return null
    }

    return { ...current, status: 'saving', submit: undefined }
  })

  if (!writing) {
    return
  }

  const resolved = await runCalls(prepared)

  try {
    await finishImage({ id: writing.id, resolved })
  } finally {
    setImageSubmitStage(writing.id, null)
  }
}

/** Persists each call as soon as it resolves, so a crash keeps paid outputs. */
async function runCalls(prepared: PreparedImage): Promise<CallOutcome[]> {
  const calls = plannedCalls(prepared.record, prepared.preset)
  const resolved: CallOutcome[] = []

  await Promise.all(
    calls.map((call) => {
      return limiterFor(prepared.record).run(async () => {
        const outcome = await submitCall({ prepared, call })

        resolved.push(outcome)

        await saveOutcome({ record: prepared.record, outcome, resolved })
      })
    }),
  )

  return resolved
}

/** Encoding stops when shutdown closes the image queue. Calls are allowed to finish. */
function throwIfStopped(signal?: AbortSignal): void {
  if (signal?.aborted === true || isImageSubmitStopped()) {
    throw new Error('Interrupted while preparing images')
  }
}
