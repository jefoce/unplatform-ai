'use client'

import { X } from 'lucide-react'

import { cancelToolRun, type ToolRunView } from '@/features/tools/tool-run-status'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

interface TileRunRowProps {
  run: ToolRunView
}

/**
 * Small running row over a tile whose record has an active tool run.
 */
export function TileRunRow(props: TileRunRowProps) {
  const { run } = props

  const handleCancel = (): void => {
    cancelToolRun(run.id)
  }

  return (
    <div
      data-edit-run={run.id}
      data-edit-status={run.status}
      className="absolute inset-x-2 bottom-2 z-20 flex items-center gap-2 rounded-control bg-scrim/60 px-2 py-1 backdrop-blur-sm linux:bg-page"
    >
      <Spinner size={14} />
      <p className="min-w-0 flex-1 truncate text-xxs text-fg">{run.label}</p>
      <Button
        size="sm"
        variant="ghost"
        className="size-6 px-0 text-fg-2"
        aria-label={`Cancel ${run.label}`}
        onClick={handleCancel}
      >
        <X size={12} aria-hidden />
      </Button>
    </div>
  )
}
