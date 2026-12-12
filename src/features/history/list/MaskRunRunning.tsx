'use client'

import { isNil } from 'lodash-es'

import { formatEstimate } from '@/core/pricing/format'
import { STATUS_HELP } from '@/core/status-help'
import { cn } from '@/lib/cn'
import type { ImageGridItem } from '@/lib/feed/output-items'

import { StatusPill } from '../status/StatusPill'
import { ImageTileMedia } from './ImageTileMedia'

interface MaskRunRunningProps {
  item: ImageGridItem
  poster: string
  radius: string
}

/**
 * Running mask edit drawn over the source cover, never as its own card.
 */
export function MaskRunRunning(props: MaskRunRunningProps) {
  const { item, poster, radius } = props
  const estimatedUsd = item.maskRun?.estimatedUsd ?? null
  let price: string | null = null

  if (!isNil(estimatedUsd)) {
    price = formatEstimate(estimatedUsd)
  }

  return (
    <div className={cn('relative size-full overflow-hidden', radius)} data-mask-run="running">
      <ImageTileMedia item={item} thumbSrc={poster} isCompleted radius={radius} />
      <span
        aria-hidden
        className={cn('pointer-events-none absolute inset-0 z-10 border-2 border-accent', radius)}
      />
      <div className="absolute inset-x-2 top-2 z-20 flex flex-col items-start gap-1">
        <StatusPill
          label={STATUS_HELP.generating.label}
          help={STATUS_HELP.generating}
          tone="accent"
          isLabelVisible
          progress={null}
        />
        {!isNil(price) && (
          <span className="rounded-chip bg-surface px-1.5 py-0.5 text-xxs font-medium text-fg-2">
            {price}
          </span>
        )}
      </div>
    </div>
  )
}
