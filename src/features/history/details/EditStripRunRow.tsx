'use client'

import { isNil } from 'lodash-es'
import { X } from 'lucide-react'

import type { ToolRunView } from '@/features/tools/tool-run-status'
import { Button } from '@/ui/Button'
import { Spinner } from '@/ui/Spinner'

interface EditStripRunRowProps {
  run: ToolRunView
  fromNumber: number
  onCancel: (id: string) => void
}

function detailOf(run: ToolRunView, fromNumber: number): string {
  if (run.isWaiting) {
    return `Waiting for ${run.waitingFor ?? 'the running tool'}`
  }

  if (isNil(run.progress)) {
    return `from V${String(fromNumber)}`
  }

  return `from V${String(fromNumber)} · ${String(Math.round(run.progress))}%`
}

/**
 * Placeholder row for a run that has not written its version yet.
 */
export function EditStripRunRow(props: EditStripRunRowProps) {
  const { run, fromNumber } = props

  const handleCancel = () => {
    props.onCancel(run.id)
  }

  return (
    <li
      data-edit-run={run.id}
      data-edit-status={run.status}
      className="flex items-center gap-1.5 rounded-lg px-2 py-1"
    >
      <div
        data-version-thumb
        className="relative flex size-7 shrink-0 items-center justify-center rounded-md bg-white/5"
      >
        <Spinner size={14} />
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-fg">{run.label}</p>
        <p className="truncate text-xxs text-fg-3">{detailOf(run, fromNumber)}</p>
      </div>

      <Button
        size="sm"
        variant="ghost"
        className="size-7 px-0 text-fg-2"
        aria-label={`Cancel ${run.label}`}
        onClick={handleCancel}
      >
        <X size={14} aria-hidden />
      </Button>
    </li>
  )
}
