import 'server-only'

import { filter, isEqual, isNil, maxBy } from 'lodash-es'

import { editStackSummary } from '@/core/edits/version-tree'
import { isNonEmptyString } from '@/core/guards'
import type { EditsSummary } from '@/core/schemas/edit-stack'

import { readEditStack } from '../repos/edit-stacks'
import { listGenerations, loadGeneration, saveGeneration } from '../repos/generations'
import { listImages, loadImage, saveImage } from '../repos/images'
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
 */
export async function syncRecordEditSummary(recordId: string): Promise<void> {
  await withLock(recordId, async () => {
    const stack = await readEditStack(recordId)
    let summary: EditsSummary | undefined

    if (!isNil(stack)) {
      summary = editStackSummary(stack)
    }

    const generation = await loadGeneration(recordId)

    if (!isNil(generation)) {
      await saveGeneration({
        ...generation,
        edits: summary,
        activityAt: nextActivityAt(generation, summary),
      })

      return
    }

    const image = await loadImage(recordId)

    if (isNil(image)) {
      return
    }

    await saveImage({ ...image, edits: summary, activityAt: nextActivityAt(image, summary) })
  })
}

/**
 * Re-syncs records whose stored edit summary no longer matches their stack.
 * Returns the number of records rewritten.
 */
export async function repairEditSummaries(): Promise<number> {
  const records = [...(await listGenerations()), ...(await listImages())]
  let repaired = 0

  for (const record of records) {
    const stack = await readEditStack(record.id)
    let expected: EditsSummary | undefined

    if (!isNil(stack)) {
      expected = editStackSummary(stack)
    }

    if (isEqual(record.edits, expected)) {
      continue
    }

    await syncRecordEditSummary(record.id)
    repaired += 1
  }

  return repaired
}
