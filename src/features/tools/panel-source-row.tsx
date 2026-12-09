'use client'

import { isNil } from 'lodash-es'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ModelOptionRow } from './model-option-row'
import { modelOptionLabel } from './tool-sources'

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
  const isUnavailable = !isNil(props.source.reason)
  let detail = ''

  if (isUnavailable) {
    detail = props.source.reason ?? ''
  } else if (props.source.engine === 'custom') {
    detail = 'Custom engine'
  }

  const handleSelect = () => {
    props.onSelect(props.source)
  }

  return (
    <ModelOptionRow
      title={title}
      description={props.description}
      detail={detail}
      isSelected={props.isSelected}
      isDisabled={isUnavailable}
      disabledReason={props.source.reason ?? undefined}
      isDownloadable={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
