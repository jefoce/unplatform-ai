'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

import { ToolCancelButton } from './tool-cancel-button'
import type { ToolFooterState } from './tool-footer-state'

interface ToolActivityPrimaryProps {
  state: ToolFooterState
  onCancel: () => void
}

/**
 * Primary action while a run is active.
 * The text and the cancel state come from the shared tool activity.
 */
export function ToolActivityPrimary(props: ToolActivityPrimaryProps) {
  const { state } = props
  const isCancelDisabled = isNil(state.run) || !state.run.canCancel

  return (
    <div data-tool-panel-footer data-tool-run className="flex items-center justify-end gap-2 pt-1">
      <Button size="md" variant="primary" className="min-w-20" data-tool-primary loading>
        {state.text}
      </Button>

      <ToolCancelButton label="Cancel" isDisabled={isCancelDisabled} onCancel={props.onCancel} />
    </div>
  )
}
