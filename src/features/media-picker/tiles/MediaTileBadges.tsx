'use client'

import { isNil } from 'lodash-es'
import { Link2 } from 'lucide-react'

import { cn } from '@/lib/cn'

import { TILE_ICON_BUTTON_CLASSES } from './tile-classes'

interface MediaTileBadgesProps {
  isMissing: boolean
  isLink: boolean
  isSelected: boolean
  selectionNumber?: number
}

/**
 * Missing, linked and selection badges for a media tile.
 */
export function MediaTileBadges(props: MediaTileBadgesProps) {
  const { isMissing, isLink, isSelected, selectionNumber } = props

  return (
    <>
      {isMissing && (
        <span className="pointer-events-none absolute top-1.5 left-1.5 z-20 rounded-chip bg-danger/20 px-1.5 py-0.5 text-xxs font-medium text-danger">
          Missing
        </span>
      )}

      {!isMissing && isLink && (
        <span
          className={cn(TILE_ICON_BUTTON_CLASSES, 'pointer-events-none absolute top-1 left-1 z-20')}
        >
          <Link2 className="size-3" aria-hidden />
        </span>
      )}

      {isSelected && !isNil(selectionNumber) && (
        <span className="pointer-events-none absolute bottom-1.5 left-1.5 z-20 flex size-5 items-center justify-center rounded-full bg-accent text-xxs font-semibold text-on-accent">
          {selectionNumber}
        </span>
      )}
    </>
  )
}
