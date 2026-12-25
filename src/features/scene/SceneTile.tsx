'use client'

import { isNil } from 'lodash-es'
import { Trash2 } from 'lucide-react'
import type { ReactNode } from 'react'

import { cn } from '@/lib/cn'

import { usePicture } from './picture-store'
import type { PictureSource } from './thumbnails'

interface SceneTileProps {
  title: string

  /** Names the picture, so it is drawn only once. */
  pictureId: string
  source: PictureSource | null

  /** A finished picture, used instead of drawing one. */
  url?: string
  icon?: ReactNode
  isActive?: boolean
  onPick: () => void
  onDelete?: () => void
}

/** Picture with a name under it. A click uses it. */
export function SceneTile(props: SceneTileProps) {
  const { title, pictureId, source, icon, isActive = false } = props
  const drawn = usePicture(pictureId, source)
  const url = props.url ?? drawn

  return (
    <div className="group/tile relative min-w-0">
      <button
        type="button"
        aria-pressed={isActive}
        title={title}
        onClick={props.onPick}
        className="block w-full text-left"
      >
        <span
          className={cn(
            'flex aspect-square w-full items-center justify-center overflow-hidden rounded-control border border-line bg-hover text-fg-2 transition group-hover/tile:border-line-strong group-hover/tile:text-fg',
            isActive && 'border-accent group-hover/tile:border-accent',
          )}
        >
          {!isNil(icon) && icon}
          {isNil(icon) && !isNil(url) && (
            // A picture drawn by this page, so the image loader has nothing to add.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={url} alt="" draggable={false} className="size-full object-cover" />
          )}
        </span>
        <span
          className={cn(
            'mt-1 block truncate text-xxs text-fg-2 group-hover/tile:text-fg',
            isActive && 'text-fg',
          )}
        >
          {title}
        </span>
      </button>
      {!isNil(props.onDelete) && (
        <button
          type="button"
          aria-label={`Delete ${title}`}
          onClick={props.onDelete}
          className="absolute top-1 right-1 flex size-7 items-center justify-center rounded-chip bg-backdrop text-fg opacity-0 transition group-hover/tile:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      )}
    </div>
  )
}
