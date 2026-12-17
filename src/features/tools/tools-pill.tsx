'use client'

import { Sparkles } from 'lucide-react'

import type { RecordKind } from '@/core/feed/grid-item'
import { STAGE_PILL_CLASSES } from '@/features/shared/stage-pill'
import type { HistoryItem } from '@/lib/feed/output-items'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

import type { ToolPanelLayout } from './panels/types'
import { ToolsPillPanel } from './tools-pill-panel'
import { useToolsPillState } from './use-tools-pill-state'

interface ToolsPillProps {
  item: HistoryItem
  kind: RecordKind
  layout?: ToolPanelLayout
}

// The viewer dialog takes focus when it opens. Keep the requested panel open.
const handleFocusOutside = (event: Event) => {
  event.preventDefault()
}

/**
 * Stage pill that opens the tool menu, then the chosen tool panel.
 */
export function ToolsPill(props: ToolsPillProps) {
  const state = useToolsPillState({ item: props.item, layout: props.layout })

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
      <PopoverContent align="end" className="w-auto p-2" onFocusOutside={handleFocusOutside}>
        <ToolsPillPanel {...state.panelProps} />
      </PopoverContent>
    </Popover>
  )
}
