import { compact, groupBy, isEmpty, isNil, orderBy } from 'lodash-es'

import type { ModelInstallView } from '@/core/models/model-types'
import { type ProgressPhase, progressPhaseOfRun } from '@/core/progress'
import type { GenerationRecord } from '@/core/schemas/generation-record'
import type { ImageRecord } from '@/core/schemas/image-record'
import { isLocalPreset } from '@/core/submit-state'
import { isRunActive } from '@/core/tools/tool-types'
import type { Transfer } from '@/features/models/transfers'
import { imageItems } from '@/lib/feed/image-items'
import { videoItem } from '@/lib/feed/video-item'

import { isCustomActiveRecord, isGraceRecord } from '../status/status-tone'
import { imageEntry } from './image-job-entry'
import { jobLineOf } from './job-line'
import { toolGroup, toolStatusText, videoGroup, videoStatusText } from './job-status'
import type {
  HistoryJobTarget,
  JobCancel,
  JobEntry,
  JobRetry,
  JobSources,
  ToolJobSource,
  ToolJobTarget,
} from './job-types'
import { timelineEntry } from './timeline-job-entry'

interface BuildJobEntriesParams {
  sources: JobSources
}

interface ThumbForParams {
  recordId: string
  videoRecords: GenerationRecord[]
  imageRecords: ImageRecord[]
}

function videoProgress(record: GenerationRecord): number | null {
  const progress = record.progress?.percent

  if (!isNil(progress)) {
    return progress
  }

  if (record.submit?.stage !== 'uploading') {
    return null
  }

  return record.submit.progress ?? null
}

function videoCancel(record: GenerationRecord): JobCancel | null {
  if (isGraceRecord(record)) {
    return { kind: 'video', recordId: record.id, record, mode: 'grace' }
  }

  if (isCustomActiveRecord(record)) {
    return { kind: 'video', recordId: record.id, record, mode: 'custom' }
  }

  return null
}

function videoEntry(record: GenerationRecord): JobEntry | null {
  const group = videoGroup(record.status, isLocalPreset(record.input.presetId))

  if (isNil(group)) {
    return null
  }

  const rawThumb = videoItem(record).thumbSrc
  let thumbSrc: string | null = null

  if (!isEmpty(rawThumb)) {
    thumbSrc = rawThumb
  }

  const cancel = videoCancel(record)

  const target: HistoryJobTarget = {
    kind: 'history',
    itemId: record.id,
    recordId: record.id,
    recordKind: 'video',
    versionId: null,
  }

  const phase: ProgressPhase = group === 'waiting' ? 'waiting' : 'running'

  return {
    id: `video:${record.id}`,
    category: 'video',
    line: jobLineOf(record.input.presetId, 'video'),
    group,
    title: record.preset.title,
    statusText: videoStatusText(record),
    thumbSrc,
    progress: videoProgress(record),
    phase,
    isActive: true,
    queuePosition: null,
    createdAt: record.createdAt,
    finishedAt: record.updatedAt,
    target,
    cancel,
    retry: null,
  }
}

function toolEntry(source: ToolJobSource, thumbSrc: string | null): JobEntry | null {
  const { view, recordKind, versionId, createdAt, updatedAt, hasRecord } = source
  const group = toolGroup(view)

  if (isNil(group)) {
    return null
  }

  let cancel: JobCancel | null = null
  let retry: JobRetry | null = null

  if (view.isInterrupted) {
    cancel = { kind: 'tool-dismiss', runId: view.id }
    retry = { kind: 'tool', runId: view.id }
  } else if (view.canCancel) {
    cancel = { kind: 'tool', runId: view.id }
  }

  // An upload run has no record yet, so the row lists it without a target.
  let target: ToolJobTarget | null = null

  if (hasRecord) {
    target = {
      kind: 'tool',
      itemId: view.itemId,
      recordId: view.recordId,
      recordKind,
      toolKind: view.kind,
      versionId,
    }
  }

  return {
    id: `tool:${view.id}`,
    category: 'tools',
    line: 'tools',
    group,
    title: view.label,
    statusText: toolStatusText(view),
    thumbSrc,
    progress: view.progress,
    phase: progressPhaseOfRun({ status: view.status, isWaiting: view.isWaiting }),
    isActive: isRunActive(view.status),
    queuePosition: null,
    createdAt,
    finishedAt: updatedAt,
    target,
    cancel,
    retry,
  }
}

function downloadEntry(model: ModelInstallView): JobEntry {
  let progress: number | null = null
  let statusText = 'Downloading'

  if (model.totalBytes > 0) {
    progress = (model.bytesOnDisk / model.totalBytes) * 100
  }

  if (model.state === 'verifying') {
    statusText = 'Verifying'
  }

  return {
    id: `download:${model.id}`,
    category: 'downloads',
    line: 'downloads',
    group: 'running',
    title: model.title,
    statusText,
    thumbSrc: null,
    progress,
    phase: 'running',
    isActive: true,
    queuePosition: null,
    createdAt: '',
    finishedAt: null,
    target: null,
    cancel: { kind: 'download', modelId: model.id },
    retry: null,
  }
}

function transferEntry(transfer: Transfer): JobEntry {
  const { id, title, statusText, progress, isWaiting, stop } = transfer
  const group = isWaiting ? 'waiting' : 'running'
  const phase = isWaiting ? 'waiting' : 'running'
  let cancel: JobCancel | null = null

  if (!isNil(stop)) {
    cancel = { kind: 'transfer', stop }
  }

  return {
    id: `transfer:${id}`,
    category: 'downloads',
    // The Mac downloads its models one after the other.
    line: 'mlx-downloads',
    group,
    title,
    statusText,
    thumbSrc: null,
    progress,
    phase,
    isActive: true,
    queuePosition: null,
    createdAt: '',
    finishedAt: null,
    target: null,
    cancel,
    retry: null,
  }
}

function isActiveDownload(model: ModelInstallView): boolean {
  return model.state === 'downloading' || model.state === 'verifying'
}

function thumbFor(params: ThumbForParams): string | null {
  const { recordId, videoRecords, imageRecords } = params

  const video = videoRecords.find((record) => {
    return record.id === recordId
  })

  if (!isNil(video)) {
    const src = videoItem(video).thumbSrc

    if (isEmpty(src)) {
      return null
    }

    return src
  }

  const image = imageRecords.find((record) => {
    return record.id === recordId
  })

  if (isNil(image)) {
    return null
  }

  return imageItems(image)[0]?.thumbSrc ?? null
}

function assignQueuePositions(entries: JobEntry[]): JobEntry[] {
  // An interrupted tool run shares the waiting group but is not queued, so it gets no position.
  const waiting = entries.filter((entry) => {
    return entry.group === 'waiting' && isNil(entry.retry)
  })

  const positions = new Map<string, number>()

  for (const list of Object.values(groupBy(waiting, 'line'))) {
    const ordered = orderBy(list, ['createdAt'], ['asc'])

    for (const [index, entry] of ordered.entries()) {
      positions.set(entry.id, index + 1)
    }
  }

  return entries.map((entry) => {
    const position = positions.get(entry.id)

    return { ...entry, queuePosition: position ?? null }
  })
}

/**
 * One grouped list of every generation, tool run and model download still
 * running or waiting.
 */
export function buildJobEntries(params: BuildJobEntriesParams): JobEntry[] {
  const { sources } = params

  const {
    videoRecords,
    imageRecords,
    toolRuns,
    downloads,
    transfers = [],
    timelineExport,
  } = sources

  const entries = compact([
    !isNil(timelineExport) && timelineEntry(timelineExport),
    ...videoRecords.map(videoEntry),
    ...imageRecords.map(imageEntry),
    ...toolRuns.map((source) => {
      const thumbSrc = thumbFor({ recordId: source.view.recordId, videoRecords, imageRecords })

      return toolEntry(source, thumbSrc)
    }),
    ...downloads.filter(isActiveDownload).map(downloadEntry),
    ...transfers.map(transferEntry),
  ])

  return assignQueuePositions(entries)
}
