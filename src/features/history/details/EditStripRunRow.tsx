'use client'

import { isNil } from 'lodash-es'
import { X } from 'lucide-react'

import type { ToolActivity } from '@/core/tools/tool-activity'
import { isActiveActivity, useToolActivity } from '@/features/tools/tool-activity-store'
import type { ToolRunView } from '@/features/tools/tool-run-status'
import { Button } from '@/ui/Button'
import { ProgressRing } from '@/ui/ProgressRing'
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

function activityDetailOf(activity: ToolActivity, fromNumber: number): string {
  const source = `from V${String(fromNumber)}`

  if (activity.phase === 'waiting') {
    return `Waiting · ${source}`
  }

  if (isNil(activity.percent)) {
    return source
  }

  return `${source} · ${String(Math.round(activity.percent))}%`
}

/**
 * Placeholder row for a run that has not written its version yet.
 */
export function EditStripRunRow(props: EditStripRunRowProps) {
  const { run, fromNumber } = props
  const activity = useToolActivity({ toolKind: run.kind, recordId: run.recordId })
  const isIdle = !isActiveActivity(activity)
  let detail = detailOf(run, fromNumber)

  if (!isIdle) {
    detail = activityDetailOf(activity, fromNumber)
  }

  let progress = run.progress

  if (!isIdle && !isNil(activity.percent)) {
    progress = activity.percent
  }

  let thumb = <Spinner size={14} />

  if (!isNil(progress)) {
    thumb = <ProgressRing value={progress} size={18} label={`${run.label} progress`} />
  }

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
        {thumb}
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-xs text-fg">{run.label}</p>
        <p className="truncate text-xxs text-fg-3">{detail}</p>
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
