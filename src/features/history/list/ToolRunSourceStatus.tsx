'use client'

import { type ReactNode, useState } from 'react'
import { isNil } from 'lodash-es'

import { isRunActive } from '@/core/tools/tool-types'
import { retryConfirmDescription, retryToolRun } from '@/features/tools/tool-retry'
import { toolRunById } from '@/features/tools/tool-run-status'
import { cn } from '@/lib/cn'
import type { HistoryItem } from '@/lib/feed/output-items'
import { RetryImage } from '@/ui/RetryImage'

import { RegenerateDialog } from '../actions/RegenerateDialog'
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
  const [isConfirmOpen, setIsConfirmOpen] = useState(false)
  const fallback = <div className={cn('size-full rounded-[inherit] bg-surface', radius)} />

  const run = toolRunById(toolRunId)

  if (isNil(run)) {
    return fallback
  }

  const confirmDescription = retryConfirmDescription({
    engine: run.engine,
    label: run.label,
    estimatedUsd: run.estimatedUsd,
  })

  const handleRetry = (): void => {
    if (isNil(confirmDescription)) {
      retryToolRun(run.id)

      return
    }

    setIsConfirmOpen(true)
  }

  const handleConfirmRetry = async (): Promise<void> => {
    retryToolRun(run.id)
    setIsConfirmOpen(false)
  }

  const view = toolPlaceholderStatusView({ run, label: item.modelTitle, onRetry: handleRetry })
  const isFailed = run.isFailed || run.isInterrupted

  return (
    <>
      <div data-tool-placeholder={run.id} className={cn('relative size-full', radius)}>
        {isFailed && <StatusOverlay view={view} fill className={radius} />}
        {!isFailed && (
          <>
            <RetryImage
              src={item.thumbSrc}
              alt=""
              className={cn('size-full object-cover', radius)}
            />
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
      {!isNil(confirmDescription) && (
        <RegenerateDialog
          open={isConfirmOpen}
          onOpenChange={setIsConfirmOpen}
          description={confirmDescription}
          onConfirm={handleConfirmRetry}
        />
      )}
    </>
  )
}
