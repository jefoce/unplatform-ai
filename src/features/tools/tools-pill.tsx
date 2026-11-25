'use client'

import { Sparkles } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { HistoryItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import { ToolsPillPanel } from './tools-pill-panel'
import { useToolsPillState } from './use-tools-pill-state'

interface ToolsPillProps {
  item: HistoryItem
  kind: RecordKind
}

/**
 * Stage pill that opens the tool menu, then the chosen tool panel.
 */
export function ToolsPill(props: ToolsPillProps) {
  const state = useToolsPillState({ item: props.item })

  return (
    <Popover open={state.isOpen} onOpenChange={state.onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Tools"
          data-tool-open={state.isOpen}
          className={STAGE_PILL_CLASSES}
        >
          <Sparkles size={16} aria-hidden />
          Tools
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-auto p-2">
        <ToolsPillPanel {...state.panelProps} />
      </PopoverContent>
    </Popover>
  )
}
