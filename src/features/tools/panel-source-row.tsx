'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { EndpointBadge } from '@/ui/EndpointBadge'

import { ModelOptionRow } from './model-option-row'
import { isSourceUnavailable, modelOptionLabel, toolOptionDetail } from './tool-sources'

interface PanelSourceRowProps {
  source: ToolAvailabilityEntry
  title?: string
  description: string | null
  isSelected: boolean
  onSelect: (source: ToolAvailabilityEntry) => void
}

/**
 * One selectable engine row with a protocol label when present.
 */
export function PanelSourceRow(props: PanelSourceRowProps) {
  const title = props.title ?? modelOptionLabel(props.source)
  const isUnavailable = isSourceUnavailable(props.source)

  const handleSelect = () => {
    props.onSelect(props.source)
  }

  return (
    <ModelOptionRow
      title={title}
      description={props.description}
      detail={toolOptionDetail(props.source)}
      leading={!isNil(props.source.badge) && <EndpointBadge badge={props.source.badge} />}
      isSelected={props.isSelected}
      isDisabled={isUnavailable}
      disabledReason={props.source.reason ?? undefined}
      isDownloadable={false}
      isOutdated={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
