'use client'

import { isNil } from 'lodash-es'
import { Sparkles } from 'lucide-react'

import { UpscalePanel } from '@/features/tools/upscale-panel'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import { ACTION_BUTTON_CLASSES } from './selection-action-classes'

interface SelectionUpscaleActionProps {
  title: string
  canUpscale: boolean
  isOpen: boolean
  items: ImageGridItem[]
  primaryItem: ImageGridItem | null
  onOpenChange: (isOpen: boolean) => void
  onStarted: () => void
  onClose: () => void
}

/**
 * Upscale button and its panel popover for the current selection.
 */
export function SelectionUpscaleAction(props: SelectionUpscaleActionProps) {
  const { title, canUpscale, isOpen, items, primaryItem } = props

  return (
    <Tooltip content={title}>
      <span className="inline-flex">
        <Popover open={isOpen} onOpenChange={props.onOpenChange}>
          <PopoverTrigger asChild>
            <button
              type="button"
              data-selection-upscale
              className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
              disabled={!canUpscale}
            >
              <Sparkles size={15} aria-hidden />
              Upscale
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="center" className="w-auto p-2">
            {!isNil(primaryItem) && (
              <UpscalePanel
                item={primaryItem}
                items={items}
                versionId={null}
                onStarted={props.onStarted}
                onClose={props.onClose}
              />
            )}
          </PopoverContent>
        </Popover>
      </span>
    </Tooltip>
  )
}
