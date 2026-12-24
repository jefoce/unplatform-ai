import 'server-only'

import { isEmpty, isNil } from 'lodash-es'

import { IMAGE_SUBMIT_PARALLEL, MAX_REQUEST_MB, REQUEST_RESERVE_MB } from '@/core/constants'
import { maskReferenceIdsOf } from '@/core/mask/input-images'
import type { ReferencePlan } from '@/core/media/media-types'
import type { ImageRecord } from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'
import { graceDelayMs } from '@/core/submit-state'
import type { Dict } from '@/core/utility-types'

import { findImagePresetAny } from '../catalog/model-catalog'
import { instanceImageLimiter } from '../health/instance-limiter'
import type { EncodedImage } from '../media/image-cache'
import { encodeImages } from '../media/image-data-url'
import { missingPresetError, submitQueueKeyOf } from '../providers/custom/record-instance'
import { getImage, saveImage } from '../repos/images'
import { getUpload } from '../repos/uploads'
import { secretsReady } from '../secrets'
import { createLimiter, type Limiter } from '../sync/limiter'
import { withLock } from '../sync/lock'
import { type EncodedReference, prepareMaskImages } from '../tools/mask/prepare'
import { type CallOutcome, plannedCalls, type PreparedImage, submitCall } from './image-calls'
import { finishImage, saveOutcome } from './image-outputs'
import { recoverFailedSaving } from './image-reconcile'
import { failImage, updateImage } from './image-record'
import { imageStopSignal, isImageSubmitStopped, setImageSubmitStage } from './image-submit-queue'
import type { SubmitOutcome } from './submit-queue-factory'

const LIMIT_BYTES = MAX_REQUEST_MB * 1024 * 1024 - REQUEST_RESERVE_MB * 1024 * 1024

const openrouterLimiter = createLimiter('imageSubmitCalls', IMAGE_SUBMIT_PARALLEL)

/** Custom runs share one limiter per pack instance. The adapter limits the submit itself. */
function limiterFor(record: ImageRecord): Limiter {
  const key = submitQueueKeyOf(record)

  if (!key.startsWith('custom:')) {
    return openrouterLimiter
  }

  const instanceKey = key.slice('custom:'.length)

  return instanceImageLimiter(instanceKey)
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

function encodedReferencesFor(plan: ReferencePlan, media: Dict<EncodedImage>): EncodedReference[] {
  return plan.images.flatMap((image) => {
    const encoded = media[image.id]

    if (isNil(encoded)) {
      return []
    }

    return [{ id: image.id, dataUrl: encoded.url }]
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

    const referenceIds = maskReferenceIdsOf(record.input, preset)

    const present = await uploadsFor(referenceIds)

    const { plan, media } = await encodeImages({
      uploads: present,
      preset,
      budgetBytes: LIMIT_BYTES,
    })

    const references = encodedReferencesFor(plan, media)

    const prepared = await prepareMaskImages({
      input: record.input,
      preset,
      referenceIds,
      references,
    })

    const hasReferences = !isEmpty(referenceIds)

    let saved = record

    if (hasReferences) {
      saved = await saveImage({
        ...record,
        submit: { ...record.submit, stage: 'uploading', progress: 100 },
      })
    }

    return { record: saved, preset, references, ...prepared, stopSignal: imageStopSignal() }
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

/**
 * Persists each call as soon as it resolves, so a crash keeps paid outputs.
 * A failed save waits for the other calls first, so recovery never races a paid image.
 */
async function runCalls(prepared: PreparedImage): Promise<CallOutcome[]> {
  const calls = plannedCalls(prepared.record, prepared.preset)
  const resolved: CallOutcome[] = []

  const settled = await Promise.allSettled(
    calls.map((call) => {
      return limiterFor(prepared.record).run(async () => {
        const outcome = await submitCall({ prepared, call })

        resolved.push(outcome)

        await saveOutcome({ record: prepared.record, outcome, resolved })
      })
    }),
  )

  const failed = settled.find((result) => {
    return result.status === 'rejected'
  })

  if (!isNil(failed)) {
    throw failed.reason
  }

  return resolved
}

/** Encoding stops when shutdown closes the image queue. Calls are allowed to finish. */
function throwIfStopped(signal?: AbortSignal): void {
  if (signal?.aborted === true || isImageSubmitStopped()) {
    throw new Error('Interrupted while preparing images')
  }
}
