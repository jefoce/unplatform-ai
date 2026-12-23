'use client'

import { activeAddOnOf, type AddOnChoice, addOnsOf } from '@/core/mlx/add-ons'
import type { MlxModelView } from '@/core/mlx/installed-model'

import { MlxChoiceField } from './MlxChoiceField'

const OFF = 'off'

interface MlxAddOnFieldProps {
  choice: AddOnChoice
  model: MlxModelView
  installed: readonly MlxModelView[]

  /** Null turns this kind of add-on off. */
  onChange: (choice: AddOnChoice, id: string | null) => void
}

/** Menu of the installed add-ons that do the same job. */
export function MlxAddOnField(props: MlxAddOnFieldProps) {
  const { choice, model, installed } = props
  const labels: Partial<Record<string, string>> = { [OFF]: choice.offLabel }

  const ids = addOnsOf(choice, { model, installed }).map((addOn) => {
    labels[addOn.id] = addOn.name

    return addOn.id
  })

  const handleChange = (value: string) => {
    const id = value === OFF ? null : value

    props.onChange(choice, id)
  }

  return (
    <MlxChoiceField
      label={choice.label}
      options={[...ids, OFF]}
      labels={labels}
      value={activeAddOnOf(choice, { model, installed })?.id ?? OFF}
      onChange={handleChange}
    />
  )
}
