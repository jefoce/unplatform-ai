'use client'

import { type RefObject, useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import useSWR from 'swr'

import type { ModelInstallView, StorageScan } from '@/core/models/model-types'
import { joinWords, plural } from '@/core/text'
import { scaled } from '@/core/time-scale'
import { DownloadDialog } from '@/features/models/DownloadDialog'
import { ModelRow } from '@/features/models/ModelRow'
import { useModelDownload } from '@/features/models/use-model-download'
import { listStorage } from '@/lib/api/models'
import { useRemoteStatusData } from '@/lib/api/remote'
import { STORAGE_KEY } from '@/lib/api/swr-keys'

import { StorageSummary } from './StorageSummary'

const STORAGE_POLL_MS = scaled(2000)

const UNREADABLE_KINDS = [
  { field: 'unreadableImages', noun: 'image' },
  { field: 'unreadableVideos', noun: 'video' },
  { field: 'unreadableTools', noun: 'tool' },
  { field: 'unreadableUploads', noun: 'upload' },
  { field: 'unreadableEditStacks', noun: 'edit stack' },
] as const

interface StorageSectionProps {
  sectionRef: RefObject<HTMLElement | null>
}

function isActiveModel(model: ModelInstallView): boolean {
  return model.state === 'downloading' || model.state === 'verifying'
}

function formatUnreadable(scan: StorageScan): string | null {
  const parts = UNREADABLE_KINDS.filter((kind) => {
    return scan[kind.field] > 0
  }).map((kind) => {
    return plural(scan[kind.field], kind.noun)
  })

  if (isEmpty(parts)) {
    return null
  }

  return `${joinWords(parts, 'and')} could not be read`
}

export function StorageSection(props: StorageSectionProps) {
  const { sectionRef } = props
  const controller = useModelDownload()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const isActive = controller.models.some(isActiveModel)
  const pollMs = isActive ? STORAGE_POLL_MS : 0

  const { data: scan } = useSWR(STORAGE_KEY, listStorage, {
    // The global 10 s dedupe window would floor the poll interval.
    dedupingInterval: STORAGE_POLL_MS,
    revalidateOnFocus: false,
    refreshInterval: pollMs,
  })

  const remote = useRemoteStatusData()

  const selected = controller.models.find((model) => {
    return model.id === selectedId
  })

  let unreadable: string | null = null

  if (!isNil(scan)) {
    unreadable = formatUnreadable(scan)
  }

  const handleDownload = (model: ModelInstallView) => {
    setSelectedId(model.id)
  }

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      setSelectedId(null)
    }
  }

  const handleReady = () => {
    setSelectedId(null)
  }

  return (
    <section ref={sectionRef} className="space-y-3" data-storage-section="">
      <div className="space-y-1">
        <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">Storage</h3>
        <p className="text-xxs text-fg-3">
          Built-in models live in ~/.unplatform-ai/models. Delete one when you need the space back.
        </p>
      </div>
      {controller.isLoading && <p className="text-xs text-fg-2">Loading models...</p>}
      {!isNil(controller.error) && (
        <p className="text-xs text-danger">Could not load the model list.</p>
      )}
      <div className="space-y-2">
        {controller.models.map((model) => {
          return (
            <ModelRow
              key={model.id}
              model={model}
              onDownload={handleDownload}
              onDelete={controller.remove}
            />
          )
        })}
      </div>
      {!isNil(scan) && <StorageSummary scan={scan} remote={remote} />}
      {!isNil(unreadable) && (
        <p className="text-xxs text-fg-3" data-storage-unreadable="">
          {unreadable}
        </p>
      )}
      <DownloadDialog
        model={selected ?? null}
        isOpen={!isNil(selected)}
        onOpenChange={handleOpenChange}
        onReady={handleReady}
        onStart={controller.start}
        onCancel={controller.cancel}
      />
    </section>
  )
}
