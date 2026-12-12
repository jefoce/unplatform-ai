'use client'

import { OptionRow } from './option-row'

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

  return <OptionRow selected={props.isSelected} title={props.label} onSelect={handleSelect} />
}
