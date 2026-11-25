'use client'

import { ModelOptionRow } from './model-option-row'

interface PanelToolChoiceProps {
  label: string
  value: string
  isSelected: boolean
  onSelect: (value: string) => void
}

/**
 * One choice row of a protocol tool option.
 */
export function PanelToolChoice(props: PanelToolChoiceProps) {
  const handleSelect = () => {
    props.onSelect(props.value)
  }

  return (
    <ModelOptionRow
      title={props.label}
      description={null}
      detail=""
      isSelected={props.isSelected}
      isDisabled={false}
      isDownloadable={false}
      onSelect={handleSelect}
      onDownload={null}
    />
  )
}
