'use client'

import { isNil } from 'lodash-es'

import { formatEstimate } from '@/core/pricing/format'
import { STATUS_HELP } from '@/core/status-help'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/output-items'
import { toastError } from '@/lib/notify'

import { cancelImageGrace } from '../actions/image-actions'
import { ActiveRunPill } from '../status/ActiveRunPill'
import type { StatusView } from '../status/status-view'
import { ImageTileMedia } from './ImageTileMedia'

interface MaskRunRunningProps {
  item: ImageGridItem
  poster: string
  radius: string
}

const RUNNING_VIEW: StatusView = {
  label: STATUS_HELP.generating.label,
  tone: 'accent',
  help: STATUS_HELP.generating,
  error: null,
}

/**
 * Running mask edit drawn over the source cover, never as its own card.
 */
export function MaskRunRunning(props: MaskRunRunningProps) {
  const { item, poster, radius } = props
  const badge = item.maskRun
  const estimatedUsd = badge?.estimatedUsd ?? null
  let price: string | null = null

  if (!isNil(estimatedUsd)) {
    price = formatEstimate(estimatedUsd)
  }

  const handleCancel = () => {
    if (isNil(badge)) {
      return
    }

    void cancelImageGrace(badge.id).catch(toastError)
  }

  if (isNil(badge)) {
    return null
  }

  return (
    <div className={cn('relative size-full overflow-hidden', radius)} data-mask-run="running">
      <ImageTileMedia item={item} thumbSrc={poster} isCompleted radius={radius} />
      <span
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 z-10 border-2 border-accent', radius)}
      />
      <div className="absolute inset-x-4 bottom-4 z-20">
        <ActiveRunPill
          view={RUNNING_VIEW}
          isLabelVisible
          priceText={price}
          onCancel={handleCancel}
          cancelLabel="Cancel mask edit"
          isGraceCancel
          graceNotBefore={badge.graceNotBefore}
        />
      </div>
    </div>
  )
}
