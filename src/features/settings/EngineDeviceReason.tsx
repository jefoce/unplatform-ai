'use client'

import type { EngineDeviceProbe } from '@/core/engines/engine-types'
import { Button } from '@/ui/Button'

interface EngineDeviceReasonProps {
  probe: EngineDeviceProbe
  isDownloading: boolean
  onDownload: () => void
}

/**
 * Stage reason for an unavailable GPU, with the pack install action when it is missing.
 */
export function EngineDeviceReason(props: EngineDeviceReasonProps) {
  const { probe } = props

  return (
    <div
      data-engine-reason=""
      className="flex items-center justify-between gap-3 rounded-control border border-line px-3 py-2"
    >
      <p role="status" className="text-xxs text-fg-2">
        {probe.reason}
      </p>
      {probe.needsPack && (
        <Button size="sm" variant="soft" loading={props.isDownloading} onClick={props.onDownload}>
          Download
        </Button>
      )}
    </div>
  )
}
