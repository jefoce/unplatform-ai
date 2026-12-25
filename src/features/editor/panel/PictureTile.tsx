import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

import { ACTIVE_TILE_CLASSES, TILE_CLASSES } from '../editor-classes'

interface PictureTileProps {
  label: string
  src: string | undefined
  isActive: boolean
  onClick: () => void
}

/** Glass tile that shows what a look or effect does to the clip. */
export function PictureTile(props: PictureTileProps) {
  const { label, src, isActive } = props

  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={props.onClick}
      className={cn(
        TILE_CLASSES,
        'group/tile min-w-0 gap-1 p-1 pb-1.5',
        isActive && ACTIVE_TILE_CLASSES,
      )}
    >
      <span className="aspect-video w-full overflow-hidden rounded-xs bg-stage">
        {!isNil(src) && (
          <RetryImage
            src={src}
            alt=""
            className="size-full object-cover ui-glide group-hover/tile:scale-110"
            draggable={false}
          />
        )}
      </span>
      <span className="max-w-full truncate text-xxs">{label}</span>
    </button>
  )
}
