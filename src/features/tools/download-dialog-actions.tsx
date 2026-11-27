'use client'

import { Button } from '@/ui/Button'

interface DownloadDialogActionsProps {
  isDownloading: boolean
  hasModels: boolean
  onCancel: () => void
  onConfirm: () => void
}

/**
 * Cancel or confirm row. While downloading only the stop action is offered.
 */
export function DownloadDialogActions(props: DownloadDialogActionsProps) {
  const { isDownloading, hasModels } = props

  if (isDownloading) {
    return (
      <div className="flex justify-end gap-2 pt-1">
        <Button size="footer" variant="soft" data-download-cancel onClick={props.onCancel}>
          Cancel download
        </Button>
      </div>
    )
  }

  return (
    <div className="flex justify-end gap-2 pt-1">
      <Button size="footer" variant="soft" onClick={props.onCancel}>
        Cancel
      </Button>
      <Button
        size="footer"
        variant="primary"
        data-download-run
        disabled={!hasModels}
        onClick={props.onConfirm}
      >
        Download and run
      </Button>
    </div>
  )
}
