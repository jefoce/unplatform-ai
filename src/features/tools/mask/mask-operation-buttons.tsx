'use client'

import { Droplets, Expand, Shrink, Trash2, Wand2 } from 'lucide-react'

import { Button } from '@/ui/Button'
import { Tooltip } from '@/ui/Tooltip'

interface MaskOperationButtonsProps {
  growStep: number
  featherStep: number
  onInvert: () => void
  onGrow: () => void
  onShrink: () => void
  onFeather: () => void
  onClear: () => void
}

export function MaskOperationButtons(props: MaskOperationButtonsProps) {
  const { growStep, featherStep } = props

  return (
    <div className="flex items-center gap-1">
      <Tooltip content="Invert mask">
        <Button size="sm" variant="ghost" aria-label="Invert mask" onClick={props.onInvert}>
          <Wand2 size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content={`Grow ${growStep}px`}>
        <Button size="sm" variant="ghost" aria-label="Grow mask" onClick={props.onGrow}>
          <Expand size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content={`Shrink ${growStep}px`}>
        <Button size="sm" variant="ghost" aria-label="Shrink mask" onClick={props.onShrink}>
          <Shrink size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content={`Feather ${featherStep}px`}>
        <Button size="sm" variant="ghost" aria-label="Feather mask" onClick={props.onFeather}>
          <Droplets size={14} aria-hidden />
        </Button>
      </Tooltip>
      <Tooltip content="Clear mask">
        <Button size="sm" variant="ghost" aria-label="Clear mask" onClick={props.onClear}>
          <Trash2 size={14} aria-hidden />
        </Button>
      </Tooltip>
    </div>
  )
}
