'use client'

import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { ImageListResult } from '@/core/api/image'
import type { RecordKind } from '@/core/feed/grid-item'
import type { ModelInstallView } from '@/core/models/model-types'
import { type ImageRecord, isAttachedImage } from '@/core/schemas/image-record'
import { isRecordSource } from '@/core/schemas/tool-record'
import { isVideoToolRole } from '@/core/tools/tool-types'
import { runEntries, runMeta, useToolRunStore } from '@/features/tools/tool-run'
import { allToolRunViews } from '@/features/tools/tool-run-status'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { useStoppedToolRuns } from '@/features/tools/use-stopped-tool-runs'
import { fetchActiveImages } from '@/lib/api/images'
import { ACTIVE_IMAGES_KEY } from '@/lib/api/swr-keys'

import type { JobEntry, ToolJobSource } from './job-types'
import { buildJobEntries } from './jobs-model'
import { useHistoryFeed } from './use-history'

function recordKindOf(view: ToolRunView): RecordKind | null {
  const meta = runMeta.get(view.id)

  if (isNil(meta)) {
    return null
  }

  if (isRecordSource(meta.body.source)) {
    return meta.body.source.recordKind
  }

  if (isVideoToolRole(meta.body.role)) {
    return 'video'
  }

  return 'image'
}

function toolSource(view: ToolRunView): ToolJobSource | null {
  const meta = runMeta.get(view.id)
  const recordKind = recordKindOf(view)

  if (isNil(meta) || isNil(recordKind)) {
    return null
  }

  const entry = runEntries.get(view.id)

  return {
    view,
    recordKind,
    versionId: meta.body.fromVersionId,
    createdAt: entry?.record?.createdAt ?? '',
    updatedAt: entry?.record?.updatedAt ?? null,
    hasRecord: isRecordSource(meta.body.source),
  }
}

function toolSources(): ToolJobSource[] {
  return allToolRunViews().flatMap((view) => {
    const source = toolSource(view)

    if (isNil(source)) {
      return []
    }

    return [source]
  })
}

/**
 * Active image records that belong in Jobs. Attached mask runs never do.
 */
export function jobImageRecords(items: ImageRecord[]): ImageRecord[] {
  return items.filter((record) => {
    return !isAttachedImage(record)
  })
}

/**
 * Every generation, tool run and model download still running or waiting.
 * Reads caches that already poll, and adds no timer of its own.
 */
export function useJobs(downloads: ModelInstallView[]): JobEntry[] {
  const { records } = useHistoryFeed()

  useStoppedToolRuns()

  useToolRunStore((state) => {
    return state.version
  })

  const { data } = useSWR<ImageListResult>(ACTIVE_IMAGES_KEY, fetchActiveImages, {
    revalidateOnFocus: false,
    revalidateOnMount: false,
    revalidateIfStale: false,
    refreshInterval: 0,
    keepPreviousData: true,
  })

  return buildJobEntries({
    sources: {
      videoRecords: records,
      imageRecords: jobImageRecords(data?.items ?? []),
      toolRuns: toolSources(),
      downloads,
    },
  })
}
