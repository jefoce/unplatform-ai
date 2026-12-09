'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { isRunActive } from '@/core/tools/tool-types'
import { retryToolRun, toolRunById } from '@/features/tools/tool-run-status'
import { cn } from '@/lib/cn'
import type { HistoryItem } from '@/lib/feed/output-items'
import { RetryImage } from '@/ui/RetryImage'

import { toolPlaceholderStatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'
import { StatusPill } from '../status/StatusPill'

interface ToolRunSourceStatusProps {
  item: HistoryItem
  toolRunId: string
  radius: string
}

/**
 * Source thumb with the run ring, or the failed card once the run ends.
 * Shared by the list row and the grid tile media.
 */
export function ToolRunSourceStatus(props: ToolRunSourceStatusProps): ReactNode {
  const { item, toolRunId, radius } = props
  const fallback = <div className={cn('size-full rounded-[inherit] bg-surface', radius)} />

  const run = toolRunById(toolRunId)

  if (isNil(run)) {
    return fallback
  }

  const handleRetry = (): void => {
    retryToolRun(run.id)
  }

  const view = toolPlaceholderStatusView({ run, label: item.modelTitle, onRetry: handleRetry })
  const isFailed = run.isFailed || run.isInterrupted

  return (
    <div data-tool-placeholder={run.id} className={cn('relative size-full', radius)}>
      {isFailed && <StatusOverlay view={view} fill className={radius} />}
      {!isFailed && (
        <>
          <RetryImage src={item.thumbSrc} alt="" className={cn('size-full object-cover', radius)} />
          {isRunActive(run.status) && (
            <div className="absolute bottom-2 left-2 z-20">
              <StatusPill
                label={view.label}
                help={view.help}
                tone={view.tone}
                isLabelVisible
                progress={view.progressPercent}
                progressPhase={view.progressPhase}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}
