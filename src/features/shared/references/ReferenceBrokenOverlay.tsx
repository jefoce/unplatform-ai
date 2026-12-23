import { isNil } from 'lodash-es'
import { FileX, Link2Off } from 'lucide-react'

import { cn } from '@/lib/cn'

import { ReferenceBrokenActions } from './ReferenceBrokenActions'

interface ReferenceBrokenOverlayProps {
  isMissing: boolean
  label?: string
  onRelink?: () => void
  onRemove?: () => void
}

/**
 * Missing or deleted file overlay for a reference tile.
 */
export function ReferenceBrokenOverlay(props: ReferenceBrokenOverlayProps) {
  const { isMissing, label } = props
  const title = isMissing ? 'File missing' : 'File deleted'
  const Icon = isMissing ? Link2Off : FileX
  const hasActions = !isNil(props.onRelink) || !isNil(props.onRemove)

  return (
    <span
      aria-label={title}
      data-broken-overlay
      className={cn(
        'absolute inset-0 flex flex-col items-center justify-center p-1',
        isMissing && 'bg-danger/15 text-danger',
        !isMissing && 'bg-page-2 text-fg-2',
        !hasActions && 'pointer-events-none',
      )}
    >
      {!hasActions && <Icon size={20} aria-hidden />}
      {hasActions && (
        <span className="flex w-full flex-col items-center gap-0.5">
          <span
            data-broken-title
            className="text-xxs leading-none font-medium tracking-tighter whitespace-nowrap"
          >
            {title}
          </span>
          <ReferenceBrokenActions
            label={label}
            onRelink={props.onRelink}
            onRemove={props.onRemove}
          />
        </span>
      )}
    </span>
  )
}
