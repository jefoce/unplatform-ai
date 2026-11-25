'use client'

import type { ReactNode } from 'react'

import { Button } from '@/ui/Button'

import { ToolCancelButton } from './tool-cancel-button'

type ToolPrimaryDataAttr = 'data-upscale-run' | 'data-matting-run'

interface ToolPanelFooterProps {
  primaryLabel: string
  isPrimaryDisabled: boolean
  isPrimaryLoading?: boolean
  isPrimaryHidden?: boolean
  primaryDataAttr?: ToolPrimaryDataAttr
  cancelLabel?: string
  extra?: ReactNode
  onCancel: () => void
  onPrimary: () => void
}

/**
 * Cancel, optional extra action and primary row shared by every tool panel.
 */
export function ToolPanelFooter(props: ToolPanelFooterProps) {
  const { primaryLabel, isPrimaryDisabled, isPrimaryLoading = false } = props
  const primaryAttrs = primaryAttrsOf(props.primaryDataAttr)

  return (
    <div className="flex justify-end gap-2 pt-1">
      <ToolCancelButton label={props.cancelLabel ?? 'Cancel'} onCancel={props.onCancel} />
      {props.extra}
      {props.isPrimaryHidden !== true && (
        <Button
          size="footer"
          variant="primary"
          className="min-w-20"
          data-tool-primary
          disabled={isPrimaryDisabled}
          loading={isPrimaryLoading}
          onClick={props.onPrimary}
          {...primaryAttrs}
        >
          {primaryLabel}
        </Button>
      )}
    </div>
  )
}

type PrimaryAttrs = Record<string, true>

function primaryAttrsOf(dataAttr: ToolPrimaryDataAttr | undefined): PrimaryAttrs {
  const attrs: PrimaryAttrs = {}

  if (dataAttr === 'data-upscale-run') {
    attrs['data-upscale-run'] = true
  }

  if (dataAttr === 'data-matting-run') {
    attrs['data-matting-run'] = true
  }

  return attrs
}
