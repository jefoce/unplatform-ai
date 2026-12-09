'use client'

import { isNil } from 'lodash-es'

import type { ToolItemView } from '@/core/feed/grid-item'
import { formatDate } from '@/lib/format'
import { RetryImage } from '@/ui/RetryImage'

interface ToolDetailsProps {
  tool: ToolItemView
}

const SETTING_CLASSES =
  'inline-flex h-6 items-center gap-1 whitespace-nowrap rounded-control bg-surface py-1.25 pl-1.5 pr-2.5 text-xxs font-semibold text-fg'

/**
 * Source thumb, settings badges and date for a tool item.
 * Stands in where a generation renders its prompt and refs.
 */
export function ToolDetails(props: ToolDetailsProps) {
  const { tool } = props
  const hasSource = tool.sourceThumbSrc !== ''

  return (
    <div data-tool-details="" className="flex shrink-0 flex-col gap-3">
      <div className="shrink-0 space-y-0.5 text-xxs text-fg-2">
        <p>{tool.engineLine}</p>
        {!isNil(tool.endpointLabel) && <p>Endpoint: {tool.endpointLabel}</p>}
      </div>

      <div className="flex items-center gap-2">
        {hasSource && (
          <RetryImage
            src={tool.sourceThumbSrc}
            alt=""
            className="size-10 shrink-0 rounded-control object-cover"
          />
        )}
        <span className="truncate text-xxs text-fg-2">{tool.sourceLabel}</span>
      </div>

      {tool.settings.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {tool.settings.map((chip) => {
            return (
              <span key={chip.key} data-tool-setting={chip.key} className={SETTING_CLASSES}>
                {chip.label}
              </span>
            )
          })}
        </div>
      )}

      <span className="text-xxs text-fg-2">{formatDate(tool.createdAt)}</span>
    </div>
  )
}
