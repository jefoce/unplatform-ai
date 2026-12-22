'use client'

import { isEmpty } from 'lodash-es'
import type { ReactNode } from 'react'

import type { LocalLoraOption } from '@/core/presets/common/local-options'
import type { LocalRun } from '@/core/schemas/local-run'
import { Popover, PopoverContent } from '@/ui/Popover'
import { StrengthRow } from '@/ui/StrengthRow'

import { strengthOf, withStrength } from './local-run'

interface LoraPopoverProps {
  options: readonly LocalLoraOption[]
  run: LocalRun | null
  onChange: (run: LocalRun) => void

  /** Button of the tab, with its own PopoverTrigger. */
  trigger: ReactNode
}

/** Text of the closed picker: how many LoRAs act on the next run. */
export function loraChipLabel(run: LocalRun | null): string {
  const count = run?.loras.length ?? 0

  if (count === 0) {
    return 'LoRA'
  }

  return `LoRA ${count}`
}

/** Every LoRA of the model with its strength. Several can act together. */
export function LoraPopover(props: LoraPopoverProps) {
  const { options, run } = props

  const handleStrengthChange = (id: string, strength: number) => {
    props.onChange(withStrength(run, { id, strength }))
  }

  return (
    <Popover>
      {props.trigger}
      <PopoverContent data-lora-picker className="w-70 space-y-3 p-4">
        <p className="text-xs font-semibold text-fg">LoRA</p>
        {isEmpty(options) && (
          <p className="text-xxs text-fg-2">Add LoRAs to this model in Settings.</p>
        )}
        {options.map((option) => {
          return (
            <StrengthRow
              key={option.id}
              id={option.id}
              name={option.name}
              value={strengthOf(run?.loras ?? [], option.id)}
              onChange={handleStrengthChange}
            />
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
