import 'server-only'

import type { ImageCost, ImageOutput, ImageRecord } from '@/core/schemas/image-record'
import { isLocalPreset, isStaleGrace } from '@/core/submit-state'

import { getImage, listImages } from '../repos/images'
import { interruptText, savingTextOf } from './image-interrupt'
import { imageStatusFor, mergeRecovered } from './image-output-helpers'
import { updateImage, updateImageStrict } from './image-record'
import { recoverSaving } from './image-recover-output'
import { isImageSubmitOwned, resumeImageSubmits } from './image-submit-queue'
import { GRACE_EXPIRED_TEXT } from './reconcile'

const SAVE_FAILED_TEXT = 'Could not save the images. The saved files may still be on disk.'

function needsInterrupt(record: ImageRecord): boolean {
  const stage = record.submit?.stage
  const isSending = stage === 'uploading' || stage === 'sending'

  return record.status === 'submitting' && isSending && !isImageSubmitOwned(record.id)
}

/** A send cut off by a crash may have reached the provider. */
function interruptCost(record: ImageRecord): ImageCost {
  if (record.submit?.stage !== 'sending') {
    return record.cost
  }

  return { ...record.cost, mayHaveBeenCharged: true }
}

interface SaveRecoveredParams {
  record: ImageRecord
  recovered: ImageOutput[]
  isUnownedOnly: boolean
}

async function saveRecovered(params: SaveRecoveredParams): Promise<void> {
  const { record, recovered, isUnownedOnly } = params

  await updateImageStrict(record.id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    if (isUnownedOnly && isImageSubmitOwned(current.id)) {
      return null
    }

    const outputs = mergeRecovered(current.outputs, recovered)
    const status = imageStatusFor(outputs)
    const text = savingTextOf(record)
    const error = status === 'completed' ? undefined : text

    return {
      ...current,
      status,
      outputs,
      error,
      errorStatus: undefined,
      submit: undefined,
      cost: { ...current.cost, mayHaveBeenCharged: !isLocalPreset(current.input.presetId) },
    }
  })
}

async function reconcileSaving(record: ImageRecord): Promise<void> {
  const recovered = await recoverSaving(record)

  await saveRecovered({ record, recovered, isUnownedOnly: true })
}

function failedOutput(output: ImageOutput): ImageOutput {
  return { id: output.id, index: output.index, status: 'failed', error: SAVE_FAILED_TEXT }
}

interface ForceSavingFailedParams {
  record: ImageRecord
  recovered: ImageOutput[]
}

/** Writes the terminal failure after the retry budget, so the record never stays saving. */
async function forceSavingFailed(params: ForceSavingFailedParams): Promise<void> {
  const { record, recovered } = params

  await updateImageStrict(record.id, (current) => {
    if (current.status !== 'saving') {
      return null
    }

    const outputs = mergeRecovered(current.outputs, recovered).map((output) => {
      if (output.status === 'pending') {
        return failedOutput(output)
      }

      return output
    })

    return {
      ...current,
      status: 'failed',
      outputs,
      error: SAVE_FAILED_TEXT,
      errorStatus: undefined,
      submit: undefined,
      cost: { ...current.cost, mayHaveBeenCharged: true },
    }
  })
}

/** Recovers a save that failed after the record reached saving, retrying the write once. */
export async function recoverFailedSaving(id: string): Promise<void> {
  const record = await getImage(id)

  if (record?.status !== 'saving') {
    return
  }

  const recovered = await recoverSaving(record)

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      await saveRecovered({ record, recovered, isUnownedOnly: false })

      return
    } catch (error) {
      if (attempt === 1) {
        console.error(`[unplatform-ai] image save recovery failed for ${id}`, error)
      }
    }
  }

  try {
    await forceSavingFailed({ record, recovered })
  } catch (error) {
    console.error(`[unplatform-ai] image save failure could not be persisted for ${id}`, error)
  }
}

function isMaybeCharged(record: ImageRecord): boolean {
  return record.status === 'saving' || record.submit?.stage === 'sending'
}

/** Shutdown gave up on an in-flight send, so the next boot must warn about the charge. */
export async function flagUnfinishedImageCharges(): Promise<void> {
  for (const record of await listImages()) {
    if (!isMaybeCharged(record) || record.cost.mayHaveBeenCharged === true) {
      continue
    }

    await updateImage(record.id, (current) => {
      if (!isMaybeCharged(current)) {
        return null
      }

      return { ...current, cost: { ...current.cost, mayHaveBeenCharged: true } }
    })
  }
}

/** Cancels stale grace records, resumes fresh ones, recovers or fails orphaned image saves. */
export async function reconcileImages(): Promise<void> {
  for (const record of await listImages()) {
    if (!isStaleGrace(record)) {
      continue
    }

    await updateImage(record.id, (current) => {
      if (!isStaleGrace(current)) {
        return null
      }

      return {
        ...current,
        status: 'cancelled',
        error: GRACE_EXPIRED_TEXT,
        submit: undefined,
      }
    })
  }

  await resumeImageSubmits()

  for (const record of await listImages()) {
    if (record.status === 'saving') {
      if (!isImageSubmitOwned(record.id)) {
        await reconcileSaving(record).catch((error: unknown) => {
          console.error(`[unplatform-ai] image ${record.id} waits for the next start`, error)
        })
      }

      continue
    }

    if (!needsInterrupt(record)) {
      continue
    }

    await updateImage(record.id, (current) => {
      if (!needsInterrupt(current)) {
        return null
      }

      return {
        ...current,
        status: 'failed',
        error: interruptText(current),
        submit: undefined,
        cost: interruptCost(current),
      }
    })
  }
}
