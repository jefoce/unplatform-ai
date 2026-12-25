import { isNil } from 'lodash-es'

import { cn } from '@/lib/cn'
import { RetryImage } from '@/ui/RetryImage'

interface PictureTileProps {
  label: string
  src: string | undefined
  isActive: boolean
  onClick: () => void
}

/** Tile that shows what a look or effect does to the clip. */
export function PictureTile(props: PictureTileProps) {
  const { label, src, isActive } = props

  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={props.onClick}
      className="group/tile flex min-w-0 flex-col items-center gap-0.5"
    >
      <span
        className={cn(
          'aspect-video w-full overflow-hidden rounded-chip border border-line-strong bg-stage group-hover/tile:border-fg-3',
          isActive && 'border-2 border-accent group-hover/tile:border-accent',
        )}
      >
        {!isNil(src) && (
          <RetryImage
            src={src}
            alt=""
            className="size-full object-cover ui-glide group-hover/tile:scale-110"
            draggable={false}
          />
        )}
      </span>
      <span className={cn('max-w-full truncate text-3xs text-fg-3', isActive && 'text-accent')}>
        {label}
      </span>
    </button>
  )
}
