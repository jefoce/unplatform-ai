'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { isRunActive } from '@/core/tools/tool-types'
import { toolRunById } from '@/features/tools/tool-run-status'
import { cn } from '@/lib/cn'
import type { HistoryItem } from '@/lib/feed/output-items'
import { RetryImage } from '@/ui/RetryImage'

import { toolPlaceholderStatusView } from '../status/status-view'
import { StatusOverlay } from '../status/StatusOverlay'
import { StatusPill } from '../status/StatusPill'

interface ToolRunPlaceholderMediaProps {
  item: HistoryItem
  radius: string
}

/**
 * Source thumb with the run ring, or the failed card once the run ends.
 */
export function ToolRunPlaceholderMedia(props: ToolRunPlaceholderMediaProps): ReactNode {
  const { item, radius } = props
  const fallback = <div className={cn('size-full rounded-[inherit] bg-surface', radius)} />

  if (isNil(item.toolRunId)) {
    return fallback
  }

  const run = toolRunById(item.toolRunId)

  if (isNil(run)) {
    return fallback
  }

  const view = toolPlaceholderStatusView({ run, label: item.modelTitle })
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
