'use client'

import { useState } from 'react'
import { Wand2 } from 'lucide-react'

import type { ToolAvailability } from '@/core/edits/tool-availability'
import type { ToolKind } from '@/core/tools/tool-kind'
import { ToolsMenu } from '@/features/tools/tools-menu'
import { cn } from '@/lib/cn'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { Tooltip } from '@/ui/Tooltip'

import { ACTION_BUTTON_CLASSES } from './selection-action-classes'

interface SelectionToolsMenuProps {
  isVideo: boolean
  availability: ToolAvailability
  isBusy: boolean
  onSelect: (tool: ToolKind) => void
}

/**
 * Tools pill for the batch bar, built from the same registry as the stage menu.
 */
export function SelectionToolsMenu(props: SelectionToolsMenuProps) {
  const { isVideo, availability, isBusy } = props
  const [isOpen, setIsOpen] = useState(false)

  const handleSelect = (tool: ToolKind) => {
    setIsOpen(false)
    props.onSelect(tool)
  }

  return (
    <Tooltip content="Tools">
      <span className="inline-flex">
        <Popover open={isOpen} onOpenChange={setIsOpen}>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Selection tools"
              className={cn(ACTION_BUTTON_CLASSES, 'gap-1.5 px-3.5')}
              disabled={isBusy}
            >
              <Wand2 size={15} aria-hidden />
              Tools
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="center" className="w-auto p-2">
            <ToolsMenu isVideo={isVideo} availability={availability} onSelect={handleSelect} />
          </PopoverContent>
        </Popover>
      </span>
    </Tooltip>
  )
}
