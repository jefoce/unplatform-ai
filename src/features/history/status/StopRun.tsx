'use client'

import { Square } from 'lucide-react'
import type { MouseEvent } from 'react'

import { cn } from '@/lib/cn'
import { Tooltip } from '@/ui/Tooltip'

import { PILL_CLASSES } from './status-tone'

interface StopRunProps {
  onStop: () => void
}

/** Ends a run on this Mac from its card. */
export function StopRun(props: StopRunProps) {
  const handleStop = (event: MouseEvent) => {
    event.stopPropagation()
    props.onStop()
  }

  return (
    <Tooltip content="Stop and free the memory">
      <button
        type="button"
        data-stop-run
        aria-label="Stop"
        onClick={handleStop}
        className={cn(PILL_CLASSES, 'ml-auto shrink-0 text-fg transition hover:bg-hover-strong')}
      >
        <Square size={14} className="shrink-0" aria-hidden />
      </button>
    </Tooltip>
  )
}
