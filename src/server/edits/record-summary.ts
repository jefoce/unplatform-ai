import 'server-only'

import { filter, isNil, maxBy } from 'lodash-es'

import { editStackSummary } from '@/core/edits/version-tree'
import { isNonEmptyString } from '@/core/guards'
import type { EditsSummary } from '@/core/schemas/edit-stack'

import { updateImage } from '../jobs/image-record'
import { readEditStack } from '../repos/edit-stacks'
import { updateGeneration } from '../repos/generations'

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
 * Copies the stack summary into its record file.
 * The update helpers keep the read and the write under the record lock.
 */
export async function syncRecordEditSummary(recordId: string): Promise<void> {
  const stack = await readEditStack(recordId)
  let summary: EditsSummary | undefined

  if (!isNil(stack)) {
    summary = editStackSummary(stack)
  }

  const generation = await updateGeneration(recordId, (record) => {
    return { ...record, edits: summary, activityAt: nextActivityAt(record, summary) }
  })

  if (!isNil(generation)) {
    return
  }

  await updateImage(recordId, (record) => {
    return { ...record, edits: summary, activityAt: nextActivityAt(record, summary) }
  })
}
