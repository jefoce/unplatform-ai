'use client'

import { useEffect, useMemo, useRef } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { toast } from 'sonner'

import { HISTORY_SCROLL_DELAY_MS } from '@/core/constants'
import type { GridItemStatus } from '@/core/feed/grid-item'
import { recordSource, sourceTitle } from '@/core/record-source'
import type { GenerationRecord, JobStatus } from '@/core/schemas/generation-record'
import { type ImageRecord, type ImageRecordStatus } from '@/core/schemas/image-record'
import { isLocalPreset } from '@/core/submit-state'
import { canonicalPrompt } from '@/lib/feed/record-selectors'
import { truncate } from '@/lib/format'
import { getPlatform } from '@/lib/platform'

import { useHistoryViewStore } from '../list/view-store'
import {
  activeIdsOf,
  readActiveIds,
  summaryChanges,
  summaryText,
  useActiveIdsPersistence,
} from './job-summary'
import { recordImageOutcome, recordVideoOutcome } from './record-outcomes'
import { useCreditsAfterJob } from './use-credits-after-job'

interface JobNotificationParams {
  records: GenerationRecord[]
  imageRecords: ImageRecord[]
  activeCount: number
  isLoading: boolean
}

const IMAGE_READY_STATUSES: ImageRecordStatus[] = ['completed', 'partial']

type NotificationKind = 'image' | 'video'

type FailureTitles = Partial<Record<GridItemStatus, string>>

const FAILED_TITLES: Record<NotificationKind, FailureTitles> = {
  video: {
    failed: 'Generation failed',
    cancelled: 'Generation cancelled',
    expired: 'Generation expired',
  },
  image: {
    failed: 'Image failed',
    cancelled: 'Image cancelled',
    expired: 'Image expired',
  },
}

interface NotifyFailureParams {
  kind: NotificationKind
  status: GridItemStatus
  description: string
  subject?: string
}

interface EndedInput {
  presetId: string
}

interface EndedRecord {
  status: GridItemStatus
  input: EndedInput
}

/** Only the user cancels a run on this Mac, and that already said so. */
function isOwnCancel(record: EndedRecord): boolean {
  return record.status === 'cancelled' && isLocalPreset(record.input.presetId)
}

/** Toasts the failure title shared by both generators, when that kind has one. */
export function notifyFailure(params: NotifyFailureParams): void {
  const { kind, status, description, subject } = params
  const title = FAILED_TITLES[kind][status]

  if (isNil(title)) {
    return
  }

  const shown = subject ?? title

  toast.error(shown, { description })
}

function scrollToRecord(id: string): void {
  document
    .getElementById(`history-item-${id}`)
    ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

/**
 * Scrolls to history and applies its status bucket, ids are not a server filter.
 */
function showChanges(records: GenerationRecord[]): void {
  const store = useHistoryViewStore.getState()

  store.resetFilters()

  const buckets = new Set(
    records.map((record) => {
      const bucket = record.status === 'completed' ? 'done' : 'failed'

      return bucket
    }),
  )

  if (buckets.size === 1) {
    store.setFilters({ status: buckets.values().next().value })
  }

  document.getElementById('history-section')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  const first = records.at(0)

  if (!isNil(first)) {
    window.setTimeout(() => {
      scrollToRecord(first.id)
    }, HISTORY_SCROLL_DELAY_MS)
  }
}

function notifyHidden(title: string, body: string): void {
  if (document.visibilityState !== 'hidden') {
    return
  }

  void getPlatform()
    .then((platform) => {
      return platform.notify(title, body)
    })
    .catch(() => {})
}

function notifyVideoChanges(before: Map<string, JobStatus>, records: GenerationRecord[]): void {
  for (const record of records) {
    const previousStatus = before.get(record.id)

    if (isNil(previousStatus) || previousStatus === record.status || isOwnCancel(record)) {
      continue
    }

    recordVideoOutcome(record)

    const body = truncate(canonicalPrompt(record), 80)
    const subject = sourceTitle(recordSource(record))

    if (record.status === 'completed') {
      toast.success(subject, {
        description: body,
        action: {
          label: 'Show',
          onClick: () => {
            scrollToRecord(record.id)
          },
        },
      })

      notifyHidden(subject, body)
    }

    notifyFailure({
      kind: 'video',
      status: record.status,
      description: record.error ?? body,
      subject,
    })
  }
}

function notifyImageChanges(before: Map<string, ImageRecordStatus>, records: ImageRecord[]): void {
  for (const record of records) {
    const previousStatus = before.get(record.id)

    if (isNil(previousStatus) || previousStatus === record.status || isOwnCancel(record)) {
      continue
    }

    recordImageOutcome(record)

    const body = truncate(record.input.prompt, 80)
    const subject = sourceTitle(recordSource(record))

    if (IMAGE_READY_STATUSES.includes(record.status)) {
      toast.success(subject, { description: body })
      notifyHidden(subject, body)
    }

    notifyFailure({
      kind: 'image',
      status: record.status,
      description: record.error ?? body,
      subject,
    })
  }
}

/**
 * Toasts for status transitions, hidden-tab notifications and the tab title.
 */
export function useJobNotifications(params: JobNotificationParams): void {
  const { records, imageRecords, activeCount, isLoading } = params
  const previous = useRef<Map<string, JobStatus> | null>(null)
  const previousImages = useRef<Map<string, ImageRecordStatus> | null>(null)
  const baseTitle = useRef<string | null>(null)
  const summaryChecked = useRef(false)

  const storedActiveIds = useMemo(() => {
    return readActiveIds()
  }, [])

  useActiveIdsPersistence(activeIdsOf(records, imageRecords))

  useCreditsAfterJob({ records, imageRecords })

  useEffect(() => {
    baseTitle.current ??= document.title
    const title = baseTitle.current

    return () => {
      if (title !== '') {
        document.title = title
      }
    }
  }, [])

  useEffect(() => {
    const title =
      activeCount > 0 ? `(${activeCount}) Generating \u00b7 Unplatform AI` : 'Unplatform AI'

    document.title = title
  }, [activeCount])

  useEffect(() => {
    if (summaryChecked.current || isLoading) {
      return
    }

    summaryChecked.current = true
    const changes = summaryChanges(records, storedActiveIds)

    if (isEmpty(changes)) {
      return
    }

    toast(summaryText(changes), {
      duration: 10_000,
      action: {
        label: 'Show',
        onClick: () => {
          showChanges(changes)
        },
      },
    })
  }, [isLoading, records, storedActiveIds])

  useEffect(() => {
    const before = previousImages.current

    previousImages.current = new Map(
      imageRecords.map((record) => {
        return [record.id, record.status]
      }),
    )

    if (!isNil(before)) {
      notifyImageChanges(before, imageRecords)
    }
  }, [imageRecords])

  useEffect(() => {
    const before = previous.current

    previous.current = new Map(
      records.map((record) => {
        return [record.id, record.status]
      }),
    )

    if (!isNil(before)) {
      notifyVideoChanges(before, records)
    }
  }, [records])
}
