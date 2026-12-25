import 'server-only'

import { filter, isEqual, isNil, maxBy } from 'lodash-es'

import { editStackSummary } from '@/core/edits/stack-summary'
import { isNonEmptyString } from '@/core/guards'
import type { EditsSummary } from '@/core/schemas/edit-stack'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'

import { readEditStackStrict } from '../repos/edit-stacks'
import { listGenerations, loadGenerationStrict, saveGeneration } from '../repos/generations'
import { listImages, loadImageStrict, saveImage } from '../repos/images'
import { withLock } from '../sync/lock'

interface ActivityRecord {
  createdAt: string
  activityAt?: string
}

function nextActivityAt(record: ActivityRecord, summary: EditsSummary | undefined): string {
  const times = filter(
    [record.createdAt, record.activityAt, summary?.lastVersionAt],
    isNonEmptyString,
  )

  return (
    maxBy(times, (value) => {
      return Date.parse(value)
    }) ?? record.createdAt
  )
}

/**
 * Copies the stack summary into its record file under the record lock, so a
 * stack rewrite and a summary sync cannot interleave into a stale cover.
 * Throws when a file cannot be read, so the old cover and count stay.
 */
export async function syncRecordEditSummary(recordId: string): Promise<void> {
  await withLock(recordId, async () => {
    const stack = await readEditStackStrict(recordId)
    let summary: EditsSummary | undefined

    if (!isNil(stack)) {
      summary = editStackSummary(stack)
    }

    const generation = await loadGenerationStrict(recordId)

    if (!isNil(generation)) {
      await saveGeneration({
        ...generation,
        edits: summary,
        activityAt: nextActivityAt(generation, summary),
      })

      return
    }

    const image = await loadImageStrict(recordId)

    if (isNil(image)) {
      return
    }

    await saveImage({ ...image, edits: summary, activityAt: nextActivityAt(image, summary) })
  })
}

type SummaryRecord = GenerationRecord | ImageRecord

/** True when the record had a wrong summary and was rewritten. */
async function repairSummary(record: SummaryRecord): Promise<boolean> {
  const stack = await readEditStackStrict(record.id)
  let expected: EditsSummary | undefined

  if (!isNil(stack)) {
    expected = editStackSummary(stack)
  }

  if (isEqual(record.edits, expected)) {
    return false
  }

  await syncRecordEditSummary(record.id)

  return true
}

/**
 * Re-syncs records whose stored edit summary no longer matches their stack.
 * An item that cannot be read keeps its summary and does not stop the others.
 * Returns the number of records rewritten.
 */
export async function repairEditSummaries(): Promise<number> {
  const records = [...(await listGenerations()), ...(await listImages())]
  let repaired = 0

  for (const record of records) {
    const isRepaired = await repairSummary(record).catch((error: unknown) => {
      console.error(`[unplatform-ai] edit summary of ${record.id} was not checked`, error)

      return false
    })

    if (isRepaired) {
      repaired += 1
    }
  }

  return repaired
}
