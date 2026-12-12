'use client'

import { Droplets, Expand, Shrink, SlidersHorizontal } from 'lucide-react'

import { cn } from '@/lib/cn'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import { MASK_CONTROL_CLASSES } from './mask-control'

interface MaskRefinePopoverProps {
  growStep: number
  featherStep: number
  onGrow: () => void
  onShrink: () => void
  onFeather: () => void
}

/**
 * Grow, shrink and feather behind one toolbar button.
 */
export function MaskRefinePopover(props: MaskRefinePopoverProps) {
  const { growStep, featherStep } = props
  const summary = `Grow ${String(growStep)} px, Feather ${String(featherStep)} px`

  return (
    <Popover>
      <Tooltip content={summary}>
        <PopoverTrigger asChild>
          <Button
            size="sm"
            variant="ghost"
            className={MASK_CONTROL_CLASSES}
            aria-label="Refine mask"
          >
            <SlidersHorizontal size={14} aria-hidden />
            Refine
          </Button>
        </PopoverTrigger>
      </Tooltip>
      <PopoverContent align="start" className="w-52 space-y-1 p-2">
        <p className="px-1 pb-1 text-xxs font-medium text-fg-3">Refine</p>
        <Button
          size="sm"
          variant="ghost"
          className={cn(MASK_CONTROL_CLASSES, 'w-full justify-start')}
          onClick={props.onGrow}
        >
          <Expand size={14} aria-hidden />
          Grow {growStep} px
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className={cn(MASK_CONTROL_CLASSES, 'w-full justify-start')}
          onClick={props.onShrink}
        >
          <Shrink size={14} aria-hidden />
          Shrink {growStep} px
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className={cn(MASK_CONTROL_CLASSES, 'w-full justify-start')}
          onClick={props.onFeather}
        >
          <Droplets size={14} aria-hidden />
          Feather {featherStep} px
        </Button>
      </PopoverContent>
    </Popover>
  )
}
