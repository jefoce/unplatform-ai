'use client'

import { Button } from '@/ui/Button'

import { CleanUpEnginePicker } from './clean-up-engine-picker'
import type { CleanUpEnginesState } from './use-clean-up-engines'
import type { CleanUpRunState } from './use-clean-up-run'

interface CleanUpFooterProps {
  engines: CleanUpEnginesState
  run: CleanUpRunState
  onRun: () => void
  onCancel: () => void
  onDownload: (modelId: string) => void
}

/**
 * Engine picker on the left, Cancel and Clean up on the right.
 */
export function CleanUpFooter(props: CleanUpFooterProps) {
  const { engines, run } = props
  const confirmLabel = run.isRunning ? 'Cleaning up' : 'Clean up'

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <CleanUpEnginePicker
        sources={engines.sources}
        selectedKey={engines.selectedKey}
        isDisabled={run.isRunning}
        onSelect={engines.onSelect}
        onDownload={props.onDownload}
      />

      <div className="flex items-center gap-2">
        <Button variant="ghost" size="md" data-clean-up-cancel onClick={props.onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="md"
          data-clean-up-submit
          loading={run.isRunning}
          disabled={!run.canRun}
          onClick={props.onRun}
        >
          {confirmLabel}
        </Button>
      </div>
    </div>
  )
}
