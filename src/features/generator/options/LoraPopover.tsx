'use client'

import { isEmpty, isNil } from 'lodash-es'
import { RotateCcw } from 'lucide-react'
import type { ReactNode } from 'react'

import type { LocalLoraOption } from '@/core/presets/common/local-options'
import type { LocalRun } from '@/core/schemas/local-run'
import { Button } from '@/ui/Button'
import { Popover, PopoverContent } from '@/ui/Popover'
import { StrengthRow } from '@/ui/StrengthRow'

import { strengthOf, withoutLoras, withStrength } from './local-run'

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

function triggerHint(option: LocalLoraOption): string | null {
  if (isNil(option.trigger)) {
    return null
  }

  return `Add to the prompt: ${option.trigger}`
}

/** Every LoRA of the model with its strength. Several can act together. */
export function LoraPopover(props: LoraPopoverProps) {
  const { options, run } = props

  const hasLoras = !isEmpty(run?.loras)

  const handleReset = () => {
    props.onChange(withoutLoras(run))
  }

  const handleStrengthChange = (id: string, strength: number) => {
    props.onChange(withStrength(run, { id, strength }))
  }

  return (
    <Popover>
      {props.trigger}
      <PopoverContent
        data-lora-picker
        className="max-h-[min(60vh,24rem)] w-72 space-y-3 overflow-y-auto p-4"
      >
        <div className="flex h-7 items-center justify-between gap-3">
          <p className="text-xs font-semibold text-fg">LoRA</p>
          {hasLoras && (
            <Button size="sm" variant="ghost" onClick={handleReset}>
              <RotateCcw size={14} aria-hidden />
              Reset
            </Button>
          )}
        </div>
        {isEmpty(options) && (
          <p className="text-xxs text-fg-2">Add LoRAs to this model in Settings.</p>
        )}
        {options.map((option) => {
          return (
            <StrengthRow
              key={option.id}
              id={option.id}
              name={option.name}
              hint={triggerHint(option)}
              value={strengthOf(run?.loras ?? [], option.id)}
              onChange={handleStrengthChange}
            />
          )
        })}
      </PopoverContent>
    </Popover>
  )
}
