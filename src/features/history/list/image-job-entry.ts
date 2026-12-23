import { isEmpty, isNil } from 'lodash-es'

import type { ProgressPhase } from '@/core/progress'
import { type ImageRecord, isAttachedImage } from '@/core/schemas/image-record'
import { canStopLocalImage, isLocalPreset } from '@/core/submit-state'
import { TOOL_CATALOG } from '@/core/tools/tool-catalog'
import { imageItems } from '@/lib/feed/image-items'

import { jobLineOf } from './job-line'
import { imageGroup, imageStatusText } from './job-status'
import type { HistoryJobTarget, JobCancel, JobEntry, JobGroup, JobRetry } from './job-types'

function imageProgress(record: ImageRecord): number | null {
  if (record.submit?.stage !== 'uploading') {
    return record.runPercent ?? null
  }

  return record.submit.progress ?? null
}

function imageGroupOf(record: ImageRecord, isMask: boolean): JobGroup | null {
  if (isMask && record.status === 'failed') {
    return 'waiting'
  }

  const isStarting = record.status === 'submitting' && isLocalPreset(record.input.presetId)

  return imageGroup(record.status, isStarting || !isNil(record.queueAhead))
}

function imageCancel(record: ImageRecord, isMask: boolean): JobCancel | null {
  if (isMask && record.status === 'failed') {
    return { kind: 'mask-dismiss', recordId: record.id }
  }

  const isGrace = record.status === 'submitting' && record.submit?.stage === 'grace'

  if (isGrace || canStopLocalImage(record)) {
    return { kind: 'image', recordId: record.id }
  }

  return null
}

function imageRetry(record: ImageRecord, isMask: boolean): JobRetry | null {
  if (isMask && record.status === 'failed') {
    return { kind: 'mask', recordId: record.id }
  }

  return null
}

function imageTitle(record: ImageRecord, isMask: boolean): string {
  if (isMask) {
    return `${TOOL_CATALOG.mask.label} · ${record.preset.title}`
  }

  return record.preset.title
}

function imagePhase(record: ImageRecord, group: JobGroup): ProgressPhase {
  if (group === 'waiting') {
    return 'waiting'
  }

  if (record.status === 'saving' && isNil(record.runPercent)) {
    return 'saving'
  }

  return 'running'
}

function imageTarget(record: ImageRecord, itemId: string): HistoryJobTarget {
  const attached = record.attachedTo

  if (isNil(attached)) {
    return {
      kind: 'history',
      itemId,
      recordId: record.id,
      recordKind: 'image',
      versionId: null,
    }
  }

  return {
    kind: 'history',
    itemId: attached.recordId,
    recordId: attached.recordId,
    recordKind: 'image',
    versionId: attached.versionId,
  }
}

export function imageEntry(record: ImageRecord): JobEntry | null {
  const isMask = isAttachedImage(record)
  const group = imageGroupOf(record, isMask)

  if (isNil(group)) {
    return null
  }

  const [first] = imageItems(record)

  if (isNil(first)) {
    return null
  }

  let thumbSrc: string | null = null

  if (!isEmpty(first.thumbSrc)) {
    thumbSrc = first.thumbSrc
  }

  return {
    id: `image:${record.id}`,
    category: 'image',
    line: jobLineOf(record.input.presetId, 'image'),
    group,
    title: imageTitle(record, isMask),
    statusText: imageStatusText(record),
    thumbSrc,
    progress: imageProgress(record),
    phase: imagePhase(record, group),
    isActive: group === 'running' || !isNil(record.queueAhead),
    queuePosition: null,
    createdAt: record.createdAt,
    finishedAt: record.updatedAt,
    target: imageTarget(record, first.id),
    cancel: imageCancel(record, isMask),
    retry: imageRetry(record, isMask),
  }
}
