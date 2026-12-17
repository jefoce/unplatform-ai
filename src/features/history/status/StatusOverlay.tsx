'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { graceDelayMs } from '@/core/submit-state'
import { useLiveProgressStore } from '@/features/history/list/live-progress-store'
import { cn } from '@/lib/cn'
import { useNow } from '@/lib/use-now'

import { ActiveStatus } from './ActiveStatus'
import { FailedStatus } from './FailedStatus'
import { PendingEffect } from './PendingEffect'
import type { StatusView } from './status-view'

function menuLayer(menu: ReactNode | undefined) {
  if (isNil(menu)) {
    return null
  }

  return <div className="absolute top-3 right-3 z-20">{menu}</div>
}

function progressLayer(percent: number | undefined, hasEdgeProgress: boolean) {
  if (!hasEdgeProgress || isNil(percent)) {
    return null
  }

  return (
    <div
      data-status-progress
      aria-hidden
      className="absolute inset-x-0 bottom-0 h-0.5 bg-hover-strong"
    >
      <div
        className="h-full bg-accent transition-[width] duration-500"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

function useLivePercent(recordId: string | undefined): number | undefined {
  return useLiveProgressStore((state) => {
    if (isNil(recordId)) {
      return
    }

    return state.byId[recordId]
  })
}

function statusViewWithPercent(view: StatusView, percent: number | undefined): StatusView {
  if (isNil(percent) || percent === view.progressPercent) {
    return view
  }

  return { ...view, progressPercent: percent }
}

function effectivePercent(view: StatusView, livePercent: number | undefined): number | undefined {
  return livePercent ?? view.progressPercent
}

interface StatusOverlayProps {
  view: StatusView
  recordId?: string
  boxAspect?: string
  fill?: boolean
  hasEdgeProgress?: boolean
  className?: string
  menu?: ReactNode
}

/**
 * Placeholder for non-completed tiles.
 * Shows status pill, glow, timer and cost.
 */
export function StatusOverlay(props: StatusOverlayProps) {
  const { view, recordId, boxAspect, fill: isFill = false, hasEdgeProgress = true } = props

  const livePercent = useLivePercent(recordId)
  const statusView = statusViewWithPercent(view, livePercent)
  const percent = effectivePercent(view, livePercent)
  const now = useNow(view.isLive === true)
  const remainingMs = graceDelayMs(view.graceNotBefore, now)
  const graceSeconds = Math.ceil(remainingMs / 1000)
  const canCancel = remainingMs > 0 && !isNil(view.onCancel)
  const aspectStyle = { aspectRatio: boxAspect ?? view.aspect ?? '1 / 1', margin: '0 auto' }
  const boxStyle = isFill ? undefined : aspectStyle

  return (
    <div
      className={cn(
        'relative overflow-hidden rounded-card bg-surface',
        isFill && 'h-full w-full',
        props.className,
      )}
      style={boxStyle}
    >
      <PendingEffect tone={view.tone} />

      {view.tone === 'red' && <FailedStatus view={view} />}
      {view.tone !== 'red' && (
        <ActiveStatus view={statusView} canCancel={canCancel} graceSeconds={graceSeconds} />
      )}
      {menuLayer(props.menu)}
      {progressLayer(percent, hasEdgeProgress)}
    </div>
  )
}
