'use client'

import { isEmpty, isNil } from 'lodash-es'

import type { ToolItemView } from '@/core/feed/grid-item'
import { useEndpointsSnapshot } from '@/features/shared/endpoints-status-context'
import { endpointById } from '@/lib/api/endpoints-status'
import { formatDate } from '@/lib/format'
import { SETTING_BADGE_CLASSES } from '@/ui/Chip'
import { RetryImage } from '@/ui/RetryImage'

interface ToolDetailsProps {
  tool: ToolItemView
}

/**
 * Source thumb, settings badges and date for a tool item.
 * Stands in where a generation renders its prompt and refs.
 */
export function ToolDetails(props: ToolDetailsProps) {
  const { tool } = props
  const { endpoints } = useEndpointsSnapshot()
  const endpoint = endpointById(endpoints, tool.endpointId)
  const endpointLabel = endpoint?.label ?? tool.endpointId
  const hasSource = tool.sourceThumbSrc !== ''

  return (
    <div data-tool-details="" className="flex shrink-0 flex-col gap-3">
      <div className="shrink-0 space-y-0.5 text-xxs text-fg-2">
        <p>{tool.engineLine}</p>
        {!isNil(endpointLabel) && <p>Endpoint: {endpointLabel}</p>}
      </div>

      <div data-tool-source-row className="flex items-center gap-2">
        {hasSource && (
          <RetryImage
            src={tool.sourceThumbSrc}
            alt=""
            className="size-10 shrink-0 rounded-control object-cover"
          />
        )}
        <span className="truncate text-xxs text-fg-2">{tool.sourceLabel}</span>
      </div>

      {!isEmpty(tool.settings) && (
        <div className="flex flex-wrap gap-2">
          {tool.settings.map((chip) => {
            return (
              <span key={chip.key} data-tool-setting={chip.key} className={SETTING_BADGE_CLASSES}>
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
