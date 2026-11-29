'use client'

import { Button } from '@/ui/Button'

import { CleanUpEnginePicker } from './clean-up-engine-picker'
import type { CleanUpEnginesState } from './use-clean-up-engines'

interface CleanUpFooterProps {
  engines: CleanUpEnginesState
  canApply: boolean
  isApplying: boolean
  onApply: () => void
  onCancel: () => void
  onDownload: (modelId: string) => void
}

/**
 * Engine picker on the left, Cancel and Apply on the right.
 */
export function CleanUpFooter(props: CleanUpFooterProps) {
  const { engines } = props

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <CleanUpEnginePicker
        sources={engines.sources}
        selectedKey={engines.selectedKey}
        isDisabled={props.isApplying}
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
          data-demo-apply="clean-up"
          loading={props.isApplying}
          disabled={!props.canApply}
          onClick={props.onApply}
        >
          Apply
        </Button>
      </div>
    </div>
  )
}
