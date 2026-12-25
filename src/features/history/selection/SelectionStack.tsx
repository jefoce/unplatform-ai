import { type HistoryItem } from '@/lib/feed/history-item'
import { posterSrc } from '@/lib/feed/record-media'
import { RetryImage } from '@/ui/RetryImage'

import { StackIcon } from './StackIcon'

interface SelectionStackProps {
  stack: string[]
  byId: Map<string, HistoryItem>
}

/** Up to three poster thumbs for the selected records, newest first. */
export function SelectionStack(props: SelectionStackProps) {
  const { stack, byId } = props

  return (
    <div data-testid="selection-stack" className="relative mr-3 ml-1 size-8 shrink-0" aria-hidden>
      {stack.map((id, index) => {
        const item = byId.get(id)

        if (!item) {
          return null
        }

        let poster = item.thumbSrc

        if (item.recordKind === 'video') {
          poster = posterSrc(item.source, 80) ?? ''
        }

        return (
          <span
            key={id}
            className="absolute inset-0 overflow-hidden rounded-chip bg-surface ring-2 ring-surface-2"
            style={{
              transform: `translateX(-${index * 5}px) rotate(-${index * 6}deg)`,
              zIndex: 3 - index,
            }}
          >
            {poster === '' && (
              <span className="flex size-full items-center justify-center text-fg-2">
                <StackIcon item={item} />
              </span>
            )}
            {poster !== '' && (
              <RetryImage
                src={poster}
                alt=""
                placeholder={<span />}
                className="size-full rounded-[inherit] object-cover"
              />
            )}
          </span>
        )
      })}
    </div>
  )
}
