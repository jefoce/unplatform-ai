'use client'

import type { ChangeEvent } from 'react'

import { MLX_ICON_KEYS, type MlxIconKey } from '@/core/mlx/installed-model'
import { MLX_NAME_MAX } from '@/core/mlx/user-preset'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'

import { MlxIconOption } from './MlxIconOption'

interface MlxNameFieldsProps {
  name: string
  icon: MlxIconKey
  onNameChange: (name: string) => void
  onIconChange: (icon: MlxIconKey) => void
}

/** Name and icon of a model, the same in the add and the edit window. */
export function MlxNameFields(props: MlxNameFieldsProps) {
  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    props.onNameChange(event.target.value)
  }

  return (
    <>
      <Field label="Name">
        <Input value={props.name} maxLength={MLX_NAME_MAX} onChange={handleNameChange} />
      </Field>
      <div className="space-y-1">
        <p className="text-xs font-medium text-fg">Icon</p>
        <div role="radiogroup" aria-label="Icon" className="flex flex-wrap gap-1.5">
          {MLX_ICON_KEYS.map((key) => {
            return (
              <MlxIconOption
                key={key}
                icon={key}
                isSelected={key === props.icon}
                onSelect={props.onIconChange}
              />
            )
          })}
        </div>
      </div>
    </>
  )
}
