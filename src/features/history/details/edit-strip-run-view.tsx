import { isNil } from 'lodash-es'
import { CircleAlert, Info } from 'lucide-react'
import type { ReactNode } from 'react'

import { progressPhaseOfRun, type ProgressView, progressView } from '@/core/progress'
import { RESTORE_NO_FACES_ROW } from '@/core/tools/restore-gate'
import type { ToolActivity } from '@/core/tools/tool-activity'
import { toolFriendlyError } from '@/core/tools/tool-errors'
import { TOOL_STOPPED_MESSAGE } from '@/core/tools/tool-types'
import { isActiveActivity } from '@/features/tools/tool-activity-store'
import type { ToolRunView } from '@/features/tools/tool-run-types'
import { formatEtaShort } from '@/lib/format'
import { ProgressMark } from '@/ui/ProgressMark'

interface DetailParams {
  run: ToolRunView
  fromNumber: number
  view: ProgressView
}

interface ActivityDetailParams {
  activity: ToolActivity
  fromNumber: number
  view: ProgressView
}

interface DetailPercentParams {
  fromNumber: number
  view: ProgressView
  etaSeconds: number | null | undefined
}

function detailWithPercent(params: DetailPercentParams): string {
  const { fromNumber, view, etaSeconds } = params
  const source = `from V${String(fromNumber)}`

  if (view.kind === 'spinner') {
    return source
  }

  if (isNil(etaSeconds)) {
    return `${source} · ${String(Math.round(view.value))}%`
  }

  return `${source} · ${String(Math.round(view.value))}% · ${formatEtaShort(etaSeconds)}`
}

function detailOf(params: DetailParams): string {
  const { run, fromNumber, view } = params

  if (run.isInterrupted) {
    return TOOL_STOPPED_MESSAGE
  }

  if (run.outcome === 'no-faces') {
    return RESTORE_NO_FACES_ROW
  }

  if (run.isFailed) {
    const raw = run.error?.message ?? 'Run failed'
    const friendly = toolFriendlyError(raw)

    if (isNil(friendly)) {
      return raw
    }

    if (isNil(friendly.hint)) {
      return friendly.title
    }

    return `${friendly.title} ${friendly.hint}`
  }

  if (run.isWaiting) {
    return `Waiting for ${run.waitingFor ?? 'the running tool'}`
  }

  return detailWithPercent({ fromNumber, view, etaSeconds: run.etaSeconds })
}

function activityDetailOf(params: ActivityDetailParams): string {
  const { activity, fromNumber, view } = params

  if (activity.phase === 'waiting') {
    return `Waiting · from V${String(fromNumber)}`
  }

  return detailWithPercent({ fromNumber, view, etaSeconds: activity.etaSeconds })
}

function thumbOf(run: ToolRunView, view: ProgressView): ReactNode {
  if (run.isInterrupted || run.isFailed) {
    return <CircleAlert size={14} className="text-danger" aria-hidden />
  }

  if (run.outcome === 'no-faces') {
    return <Info size={14} className="text-fg-2" aria-hidden />
  }

  return <ProgressMark view={view} size={18} label={`${run.label} progress`} />
}

interface RowViewParams {
  run: ToolRunView
  fromNumber: number
  activity: ToolActivity
}

export interface RowView {
  detail: string
  thumb: ReactNode
}

export function rowViewOf(params: RowViewParams): RowView {
  const { run, fromNumber, activity } = params
  const isIdle = !isActiveActivity(activity)
  const phase = progressPhaseOfRun({ status: run.status, isWaiting: run.isWaiting })
  let progress = run.progress

  if (!isIdle && !isNil(activity?.percent)) {
    progress = activity.percent
  }

  const view = progressView({ phase, progress })
  let detail = detailOf({ run, fromNumber, view })

  if (!isIdle && !run.isInterrupted && !run.isFailed && run.outcome !== 'no-faces') {
    detail = activityDetailOf({ activity, fromNumber, view })
  }

  return { detail, thumb: thumbOf(run, view) }
}

export function runFriendlyError(run: ToolRunView) {
  if (!run.isFailed) {
    return null
  }

  return toolFriendlyError(run.error?.message ?? '')
}
