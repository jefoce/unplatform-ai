'use client'

import { Button } from '@/ui/Button'

import { ToolCancelButton } from './tool-cancel-button'
import type { ToolRunView } from './tool-run-status'

interface ToolRunErrorProps {
  run: ToolRunView
  onRetry: () => void
  onClose: () => void
}

/**
 * Error text with Retry and Close after a run failed.
 */
export function ToolRunError(props: ToolRunErrorProps) {
  const { run } = props
  const message = run.error?.message ?? 'The tool run failed'

  return (
    <div data-tool-panel-footer data-tool-run-error className="space-y-2 pt-1">
      <p className="text-xs text-danger">{message}</p>

      <div className="flex justify-end gap-2">
        <ToolCancelButton label="Close" onCancel={props.onClose} />
        <Button size="md" variant="primary" className="min-w-20" onClick={props.onRetry}>
          Retry
        </Button>
      </div>
    </div>
  )
}
