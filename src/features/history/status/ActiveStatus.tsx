'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import { GraceCancelSlot } from './GraceCancelSlot'
import type { StatusView } from './status-view'
import { StatusPill } from './StatusPill'
import { StopRun } from './StopRun'
import { usePillFit } from './use-pill-fit'

interface ActiveStatusProps {
  view: StatusView
  isLive: boolean
}

/**
 * Active card: pill and optional grace cancel.
 */
export function ActiveStatus(props: ActiveStatusProps) {
  const { view, isLive } = props
  const rowRef = useRef<HTMLDivElement>(null)
  const fit = usePillFit(rowRef)

  return (
    <div className="absolute inset-x-4 top-4 z-10 flex flex-col gap-3 @max-[239px]:inset-x-3 @max-[239px]:top-3">
      <div ref={rowRef} className="flex flex-nowrap items-center gap-2 @max-[239px]:gap-1.5">
        <StatusPill
          label={view.label}
          help={view.help}
          tone={view.tone}
          isLabelVisible={fit !== 'icons'}
          progress={view.progressPercent}
          progressPhase={view.progressPhase}
        />

        {!isNil(view.graceNotBefore) && !isNil(view.onCancel) && (
          <GraceCancelSlot
            key={view.graceNotBefore}
            notBefore={view.graceNotBefore}
            isLive={isLive}
            onCancel={view.onCancel}
            isLocal={view.isLocal}
            isLabelVisible={fit === 'full'}
          />
        )}
        {view.canStop === true && !isNil(view.onCancel) && (
          <StopRun onCancel={view.onCancel} isLabelVisible={fit === 'full'} />
        )}
      </div>
    </div>
  )
}
