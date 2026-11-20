'use client'

import { Button } from '@/ui/Button'

interface MaskEditActionsProps {
  width: number
  height: number
  label: string
  isSaving: boolean
  canSave: boolean
  onCancel: () => void
  onSave: () => Promise<void>
}

export function MaskEditActions(props: MaskEditActionsProps) {
  const { width, height, label, isSaving, canSave } = props

  const handleSave = () => {
    void props.onSave()
  }

  return (
    <div data-mask-actions className="flex items-center justify-between gap-3 px-1">
      <p className="text-xs text-fg-3">
        {width} × {height} px · editing {label}
      </p>
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={props.onCancel}>
          Cancel
        </Button>
        <Button
          variant="primary"
          size="sm"
          loading={isSaving}
          disabled={!canSave}
          onClick={handleSave}
        >
          Save as new version
        </Button>
      </div>
    </div>
  )
}
