'use client'

import { isNil } from 'lodash-es'

import { Button } from '@/ui/Button'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
  isCutting: boolean
  canCutout: boolean
  canExport: boolean
  isGeneratorMode: boolean
  generateReason: string | null
  canGenerate: boolean
  isGenerating: boolean
  onCancel: () => void
  onCutout: () => void
  onGenerate: () => void
  onExport: () => void
}

export function MaskEditActions(props: MaskEditActionsProps) {
  const { width, height, label, isCutting, canCutout, canExport } = props

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <p className="text-xs text-fg-3">
        {width} × {height} px · editing {label}
      </p>
      <div className="flex flex-col items-end gap-1">
        {props.isGeneratorMode && !isNil(props.generateReason) && (
          <p data-mask-generate-reason className="text-xxs text-fg-3">
            {props.generateReason}
          </p>
        )}
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={props.onCancel}>
            Cancel
          </Button>
          <Button variant="outline" size="sm" disabled={!canExport} onClick={props.onExport}>
            Export mask
          </Button>
          {props.isGeneratorMode && (
            <Button
              variant="primary"
              size="sm"
              loading={props.isGenerating}
              disabled={!props.canGenerate}
              onClick={props.onGenerate}
            >
              Generate
            </Button>
          )}
          {!props.isGeneratorMode && (
            <Button
              variant="primary"
              size="sm"
              loading={isCutting}
              disabled={!canCutout}
              onClick={props.onCutout}
            >
              Cut out
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
