'use client'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'

import { ModelOptionRow } from './model-option-row'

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
  const title = props.title ?? props.source.title
  const detail = props.source.engine === 'custom' ? props.source.title : ''

  const handleSelect = () => {
    props.onSelect(props.source)
  }

  return (
    <ModelOptionRow
      title={title}
      description={props.description}
      detail={detail}
      isSelected={props.isSelected}
      isDisabled={false}
      isDownloadable={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
