'use client'

import { Sparkles } from 'lucide-react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { UpscalePanel, type UpscaleRunChoice } from './upscale-panel'

interface UpscalePopoverProps {
  item: ImageGridItem
  sources: ToolAvailabilityEntry[]
  isOpen: boolean
  isRunning: boolean
  progress: number | null
  onOpenChange: (isOpen: boolean) => void
  onRun: (choice: UpscaleRunChoice) => void
  onDownload: (modelId: string) => void
  priceUsd?: number | null
}

/**
 * Stage popover wrapper around the upscale panel.
 */
export function UpscalePopover(props: UpscalePopoverProps) {
  const handleClose = () => {
    props.onOpenChange(false)
  }

  return (
    <Popover open={props.isOpen} onOpenChange={props.onOpenChange}>
      <PopoverTrigger asChild>
        <button type="button" aria-label="Tools" className={STAGE_PILL_CLASSES}>
          <Sparkles size={16} aria-hidden />
          Tools
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72">
        <UpscalePanel
          item={props.item}
          sources={props.sources}
          isRunning={props.isRunning}
          progress={props.progress}
          onCancel={handleClose}
          onClose={handleClose}
          onRun={props.onRun}
          onDownload={props.onDownload}
          priceUsd={props.priceUsd}
        />
      </PopoverContent>
    </Popover>
  )
}
