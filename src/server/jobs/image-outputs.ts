import 'server-only'

import { groupBy, isNil } from 'lodash-es'

import { isNonEmptyString, isOneOf } from '@/core/guards'
import type { RecordJob } from '@/core/schemas/generation-record'
import {
  IMAGE_OUTPUT_MEDIA_TYPES,
  type ImageOutput,
  type ImageRecord,
} from '@/core/schemas/image-record'

import { writeImageOutput } from '../media/image-files'
import { providerStatusOf } from '../providers/provider-error'
import type { ImageResultItem, JobRef } from '../providers/types'
import { removeImageOutputFile } from '../repos/images'
import { MASK_FRAMING_MESSAGE, MaskAlignmentError } from '../tools/mask/align-guard'
import { deleteFinishedResult } from './delete-finished-result'
import { type CallOutcome, errorText, seedForImage } from './image-calls'
import { maskComposite } from './image-mask-composite'
import {
  costFor,
  failedOutput,
  failedRange,
  imageStatusFor,
  plannedOutputId,
  recordError,
  recordErrorStatus,
  warnOverEstimate,
} from './image-output-helpers'
import { updateImageStrict } from './image-record'

interface SaveItemParams {
  record: ImageRecord
  item: ImageResultItem
  index: number
  outputId: string
}

async function saveItem(params: SaveItemParams): Promise<ImageOutput> {
  const { record, item, index, outputId } = params

  if ('error' in item) {
    return failedOutput({ id: outputId, index, error: item.error })
  }

  if (!isOneOf(IMAGE_OUTPUT_MEDIA_TYPES, item.mediaType)) {
    return failedOutput({
      id: outputId,
      index,
      error: `Unsupported image type: ${item.mediaType.slice(0, 40)}`,
    })
  }

  const raw = Buffer.from(item.b64, 'base64')

  try {
    // The composite lands in the edit stack. The generation record keeps the
    // provider's own file for debugging, never as a version.
    await maskComposite({ record, index, bytes: raw })
  } catch (error) {
    if (error instanceof MaskAlignmentError) {
      return failedOutput({ id: outputId, index, error: MASK_FRAMING_MESSAGE })
    }

    throw error
  }

  const saved = await writeImageOutput({
    recordId: record.id,
    outputId,
    index,
    bytes: raw,
    mediaType: item.mediaType,
  })

  return { ...saved, seed: seedForImage(record.seedUsed, index) }
}

async function outcomesFor(record: ImageRecord, outcome: CallOutcome): Promise<ImageOutput[]> {
  if (!isNil(outcome.error)) {
    return failedRange({ record, outcome, error: outcome.error })
  }

  const outputs: ImageOutput[] = []
  const returned = outcome.items.length

  for (let offset = 0; offset < outcome.count; offset += 1) {
    const item = outcome.items[offset]
    const index = outcome.start + offset
    const outputId = plannedOutputId(record, index)

    if (isNil(item)) {
      const error = `The provider returned ${returned} of ${outcome.count} images`

      outputs.push(failedOutput({ id: outputId, index, error }))
      continue
    }

    try {
      outputs.push(await saveItem({ record, item, index, outputId }))
    } catch (error) {
      outputs.push(
        failedOutput({
          id: outputId,
          index,
          error: errorText(error),
          errorStatus: providerStatusOf(error),
        }),
      )
    }
  }

  return outputs
}

interface MergeOutputsParams {
  current: ImageOutput[]
  saved: ImageOutput[]
}

function mergeOutputs(params: MergeOutputsParams): ImageOutput[] {
  const { current, saved } = params

  const byIndex = new Map(
    current.map((output) => {
      return [output.index, output]
    }),
  )

  for (const output of saved) {
    byIndex.set(output.index, output)
  }

  return [...byIndex.values()].sort((left, right) => {
    return left.index - right.index
  })
}

interface SaveOutcomeParams {
  record: ImageRecord
  outcome: CallOutcome
  resolved: CallOutcome[]
}

interface AdoptParams {
  current: ImageRecord
  written: ImageOutput[]
  resolved: CallOutcome[]
}

/** Merges files into a record whose status changed mid-save. Never drops a paid image. */
function adopt(params: AdoptParams): ImageRecord {
  const { current, written, resolved } = params
  const outputs = mergeOutputs({ current: current.outputs, saved: written })
  const cost = costFor(current, resolved)

  const hasSaved = written.some((output) => {
    return output.status === 'saved'
  })

  if (!hasSaved) {
    return { ...current, outputs, cost }
  }

  return {
    ...current,
    status: imageStatusFor(outputs),
    outputs,
    cost,
    submit: undefined,
    error: recordError(resolved),
    errorStatus: recordErrorStatus(resolved),
  }
}

function recordJobOf(job: JobRef | undefined): RecordJob | undefined {
  if (isNil(job)) {
    return undefined
  }

  return { id: job.jobId, submittedAt: job.submittedAt }
}

/**
 * Writes one call's files, then merges its outputs into the record under the lock.
 * The files go away only with a deleted record. Any other failure leaves them on disk, where
 * the recovery picks them up.
 */
export async function saveOutcome(params: SaveOutcomeParams): Promise<void> {
  const { record, outcome, resolved } = params
  const written = await outcomesFor(record, outcome)

  const saved = await updateImageStrict(record.id, (current) => {
    const job = current.job ?? recordJobOf(outcome.job)
    let merged = current

    if (!isNil(job)) {
      merged = { ...current, job }
    }

    if (merged.status === 'saving') {
      return {
        ...merged,
        outputs: mergeOutputs({ current: merged.outputs, saved: written }),
        cost: costFor(merged, resolved),
      }
    }

    return adopt({ current: merged, written, resolved })
  })

  if (isNil(saved)) {
    await Promise.all(
      written.map((output) => {
        return removeImageOutputFile(output)
      }),
    )
  }
}

interface FinishImageParams {
  id: string
  resolved: CallOutcome[]
}

/** Marks the saved record terminal once every call resolved. */
export async function finishImage(params: FinishImageParams): Promise<void> {
  const { id, resolved } = params

  const saved = await updateImageStrict(id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    const status = imageStatusFor(current.outputs)
    let error: string | undefined
    let errorStatus: number | undefined

    if (status !== 'completed') {
      error = recordError(resolved)
      errorStatus = recordErrorStatus(resolved)
    }

    return {
      ...current,
      status,
      error,
      errorStatus,
    }
  })

  if (!isNil(saved)) {
    warnOverEstimate(saved)
    releaseFinishedJobs(saved, resolved)
  }
}

/** Every image this call was planned to return has its file on disk. */
function isCallWritten(record: ImageRecord, call: CallOutcome): boolean {
  if (!isNil(call.error)) {
    return false
  }

  const written = record.outputs.filter((output) => {
    return (
      output.status === 'saved' &&
      isNonEmptyString(output.file) &&
      output.index >= call.start &&
      output.index < call.start + call.count
    )
  })

  return written.length === call.count
}

/**
 * Deletes a remote job only when all of its images are saved.
 * A failed or missing image keeps the job, since the provider holds the only copy.
 */
function releaseFinishedJobs(record: ImageRecord, resolved: readonly CallOutcome[]): void {
  const callsByJob = groupBy(resolved, (call) => {
    return call.job?.jobId ?? ''
  })

  for (const calls of Object.values(callsByJob)) {
    const job = recordJobOf(calls[0]?.job)

    const isWritten = calls.every((call) => {
      return isCallWritten(record, call)
    })

    if (isNil(job) || !isWritten) {
      continue
    }

    deleteFinishedResult({ record: { ...record, job }, kind: 'image' })
  }
}
