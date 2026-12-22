'use client'

import { isEmpty } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import type { LocalLora } from '@/core/schemas/local-run'
import { StrengthRow } from '@/ui/StrengthRow'

interface MlxPresetLorasProps {
  loras: readonly MlxModelView[]
  value: readonly LocalLora[]
  onChange: (loras: LocalLora[]) => void
}

/** Strength of every LoRA of the model inside one preset. */
export function MlxPresetLoras(props: MlxPresetLorasProps) {
  const { loras, value } = props

  if (isEmpty(loras)) {
    return null
  }

  const handleStrengthChange = (id: string, strength: number) => {
    const others = value.filter((lora) => {
      return lora.id !== id
    })

    if (strength === 0) {
      props.onChange(others)

      return
    }

    props.onChange([...others, { id, strength }])
  }

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-fg">LoRAs</p>
      {loras.map((lora) => {
        const current = value.find((item) => {
          return item.id === lora.id
        })

        return (
          <StrengthRow
            key={lora.id}
            id={lora.id}
            name={lora.name}
            value={current?.strength ?? 0}
            onChange={handleStrengthChange}
          />
        )
      })}
    </div>
  )
}
