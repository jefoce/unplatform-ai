'use client'

import type { ModelInstallView } from '@/core/models/model-types'
import { DownloadProgress } from '@/features/models/download-progress'
import { Button } from '@/ui/Button'

interface ToolDownloadProgressProps {
  models: ModelInstallView[]
  onCancel: () => void
}

/**
 * In-panel download rows shown after a tool run confirms its packs.
 */
export function ToolDownloadProgress(props: ToolDownloadProgressProps) {
  const { models } = props

  if (models.length === 0) {
    return null
  }

  return (
    <div data-tool-download className="space-y-2 rounded-lg border border-line px-3 py-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xxs text-fg-2">Downloading models...</p>
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          Cancel
        </Button>
      </div>

      {models.map((model) => {
        return <DownloadProgress key={model.id} model={model} actionError={null} />
      })}
    </div>
  )
}
