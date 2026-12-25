import 'server-only'

import { randomUUID } from 'node:crypto'

import { isNil } from 'lodash-es'

import type { GenerationRecord } from '@/core/schemas/generation-record'
import { editRetryOf } from '@/core/video-edit/retry-decision'

import { HttpError } from '../errors'
import { deleteGeneration } from '../jobs/generation-actions'
import { loadGenerationStrict, updateGenerationStrict } from '../repos/generations'
import { secretsReady } from '../secrets'
import { withLock } from '../sync/lock'
import { createGeneration } from './create-generation'

type EditRetry = ReturnType<typeof editRetryOf>

interface ClosedRun {
  record: GenerationRecord
  retry: EditRetry
}

function assertCanRetry(retry: EditRetry): void {
  if (retry === 'blocked') {
    throw new HttpError(409, 'This run is no longer failed')
  }

  if (retry === 'download') {
    throw new HttpError(409, 'This video is paid already. Download it again instead.')
  }
}

/**
 * Checks the failed run and takes it out of reach of another retry, in one locked step.
 * Returns the run as it was. Anything but a saved close throws, so nothing starts after it.
 */
async function closeFailedRun(id: string): Promise<ClosedRun> {
  const closed: ClosedRun[] = []

  const saved = await updateGenerationStrict(id, (record) => {
    const retry = editRetryOf(record)

    assertCanRetry(retry)
    closed.push({ record, retry })

    return { ...record, status: 'cancelled', error: undefined }
  })

  const [run] = closed

  if (isNil(saved) || isNil(run)) {
    throw new HttpError(404, 'This run was already replaced or dismissed')
  }

  return run
}

/**
 * Brings the failed run back after a new one was refused. When this fails the run stays
 * closed, which costs a row and never a second charge.
 */
async function reopenFailedRun(record: GenerationRecord): Promise<void> {
  const { id, status, error } = record

  await updateGenerationStrict(id, (current) => {
    return { ...current, status, error }
  }).catch((cause: unknown) => {
    console.error(`[unplatform-ai] failed edit ${id} stays closed`, cause)
  })
}

/**
 * The run an interrupted start left behind, or null when none was saved for sure.
 */
async function savedRun(id: string): Promise<GenerationRecord | null> {
  try {
    return await loadGenerationStrict(id)
  } catch (error) {
    console.error(`[unplatform-ai] cannot tell whether edit ${id} was saved`, error)

    throw new HttpError(
      500,
      `The new run may have started. Look for it in History and in your OpenRouter activity before you pay again (${id}).`,
    )
  }
}

interface StartRunParams {
  record: GenerationRecord
  expectedUsd: number
}

/**
 * Starts the new run. An error after it was saved still leaves it queued, so the saved record
 * counts and not the error. The failed run comes back only when no new one exists.
 */
async function startRun(params: StartRunParams): Promise<GenerationRecord> {
  const { record, expectedUsd } = params
  const id = randomUUID()

  try {
    return await createGeneration(record.input, { id, expectedUsd })
  } catch (error) {
    const saved = await savedRun(id)

    if (!isNil(saved)) {
      return saved
    }

    await reopenFailedRun(record)

    throw error
  }
}

/**
 * Starts a new paid run in place of a failed edit, once.
 * The failed run is checked and closed on disk before the new one starts, so a stale row, a
 * second window or a later error cannot lead to another one.
 */
export async function retryEdit(id: string, expectedUsd: number): Promise<GenerationRecord> {
  await secretsReady()

  return withLock(`edit-retry:${id}`, async () => {
    const { record, retry } = await closeFailedRun(id)
    const created = await startRun({ record, expectedUsd })

    // A run that may have been charged keeps its record, the only trace of the charge.
    if (retry === 'paid') {
      await deleteGeneration(id).catch((error: unknown) => {
        console.error(`[unplatform-ai] failed edit ${id} was not deleted`, error)
      })
    }

    return created
  })
}
