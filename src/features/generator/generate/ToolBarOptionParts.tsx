'use client'

import { isNil } from 'lodash-es'
import { ChevronDown, Download } from 'lucide-react'
import type { ReactNode } from 'react'

import type { ToolAvailabilityEntry } from '@/core/tools/tool-types'
import { ModelOptionList } from '@/features/tools/model-option-list'
import { OptionRow } from '@/features/tools/option-row'
import { modelOptionLabel, toolSourceKeyOrNull } from '@/features/tools/tool-sources'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'

export interface ToolChoice {
  value: string
  title: string
  subtitle: string
}

interface ChipPopoverProps {
  label: string
  children: ReactNode
}

/**
 * A setting chip that opens its options in a popover.
 */
export function chipPopover(props: ChipPopoverProps): ReactNode {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip size="sm">
          {props.label}
          <ChevronDown size={12} aria-hidden />
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-50 w-64">
        {props.children}
      </PopoverContent>
    </Popover>
  )
}

interface ChoiceRowsProps {
  label: string
  choices: readonly ToolChoice[]
  value: string
  onSelect: (value: string) => void
}

/**
 * Radio rows shared by every tool parameter popover.
 */
export function choiceRows(props: ChoiceRowsProps): ReactNode {
  const { label, choices, value } = props

  return (
    <div role="radiogroup" aria-label={label} className="space-y-1">
      {choices.map((choice) => {
        const handleSelect = (): void => {
          props.onSelect(choice.value)
        }

        return (
          <OptionRow
            key={choice.value}
            selected={choice.value === value}
            title={choice.title}
            subtitle={choice.subtitle}
            onSelect={handleSelect}
          />
        )
      })}
    </div>
  )
}

interface ToolModelChipProps {
  sources: ToolAvailabilityEntry[]
  selected: ToolAvailabilityEntry | null
  onSelect: (key: string) => void
  onDownload: (modelId: string) => void
}

/**
 * First bar chip: the selected tool model, with its install state.
 */
export function toolModelChip(props: ToolModelChipProps): ReactNode {
  const { sources, selected } = props

  let label = 'Model'

  if (!isNil(selected)) {
    label = modelOptionLabel(selected)
  }

  const isMissing = !isNil(selected) && !selected.installed

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip size="sm" aria-label="Tool model">
          {isMissing && <Download size={12} aria-hidden />}
          {label}
          <ChevronDown size={12} aria-hidden />
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="start" className="z-50 w-72">
        <ModelOptionList
          label="Tool model"
          sources={sources}
          activeKey={toolSourceKeyOrNull(selected)}
          onSelect={props.onSelect}
          onDownload={props.onDownload}
        />
      </PopoverContent>
    </Popover>
  )
}
