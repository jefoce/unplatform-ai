'use client'

import { type RefObject, useState } from 'react'
import { isNil } from 'lodash-es'
import useSWR from 'swr'

import type { ModelInstallView } from '@/core/models/model-types'
import { DownloadDialog } from '@/features/models/download-dialog'
import { ModelRow } from '@/features/models/model-row'
import { useModelDownload } from '@/features/models/use-model-download'
import { listStorage } from '@/lib/api/models'
import { STORAGE_KEY } from '@/lib/api/swr-keys'
import { formatBytes } from '@/lib/format'

const STORAGE_POLL_MS = 2000

interface StorageSectionProps {
  sectionRef: RefObject<HTMLElement | null>
}

function isActiveModel(model: ModelInstallView): boolean {
  return model.state === 'downloading' || model.state === 'verifying'
}

export function StorageSection(props: StorageSectionProps) {
  const { sectionRef } = props
  const controller = useModelDownload()
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const isActive = controller.models.some(isActiveModel)
  const pollMs = isActive ? STORAGE_POLL_MS : 0

  const { data: scan } = useSWR(STORAGE_KEY, listStorage, {
    revalidateOnFocus: false,
    refreshInterval: pollMs,
  })

  const selected = controller.models.find((model) => {
    return model.id === selectedId
  })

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
      {!isNil(scan) && (
        <dl className="grid grid-cols-3 gap-2 rounded-xl bg-surface-2 px-3 py-2 text-xxs">
          <div className="space-y-0.5">
            <dt className="text-fg-3">Models</dt>
            <dd className="text-fg-2">{formatBytes(scan.models.bytes)}</dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-fg-3">Edit stacks</dt>
            <dd className="text-fg-2">{formatBytes(scan.edits.bytes)}</dd>
          </div>
          <div className="space-y-0.5">
            <dt className="text-fg-3">Caches</dt>
            <dd className="text-fg-2">{formatBytes(scan.caches.bytes)}</dd>
          </div>
        </dl>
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
