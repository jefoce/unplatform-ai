'use client'

import { isEmpty, isNil } from 'lodash-es'

import {
  ADD_ON_CHOICES,
  type AddOnChoice,
  addOnsOf,
  referenceSpecOf,
  referenceText,
} from '@/core/mlx/add-ons'
import type { MlxModelView } from '@/core/mlx/installed-model'
import type { MlxRunSettings } from '@/core/mlx/run-settings'
import { canDrawTwoSizes } from '@/core/mlx/two-sizes'

import { MlxAddOnField } from './MlxAddOnField'
import { MlxTwoSizeField } from './MlxTwoSizeField'

interface MlxAddOnFieldsProps {
  model: MlxModelView

  /** Add-ons and LoRAs of any model. */
  loras: readonly MlxModelView[]
  settings: MlxRunSettings
  onChange: (settings: MlxRunSettings) => void
}

/** One menu per kind of add-on. The kinds combine, and add-ons of one kind replace each other. */
export function MlxAddOnFields(props: MlxAddOnFieldsProps) {
  const { settings } = props
  const model = { ...props.model, settings }

  const installed = props.loras.filter((lora) => {
    return lora.state === 'installed'
  })

  const shown = ADD_ON_CHOICES.filter((choice) => {
    return !isEmpty(addOnsOf(choice, { model, installed }))
  })

  const spec = referenceSpecOf(model, installed)

  const handleChange = (choice: AddOnChoice, id: string | null) => {
    props.onChange({ ...settings, addOns: { ...settings.addOns, [choice.id]: id } })
  }

  const handleTwoSize = (isTwoSize: boolean) => {
    props.onChange({ ...settings, isTwoSize })
  }

  return (
    <>
      {!isNil(spec) && <p className="text-xxs text-fg-2">{referenceText(spec)}</p>}
      {shown.map((choice) => {
        return (
          <MlxAddOnField
            key={choice.id}
            choice={choice}
            model={model}
            installed={installed}
            onChange={handleChange}
          />
        )
      })}
      {canDrawTwoSizes(model, installed) && (
        <MlxTwoSizeField isOn={settings.isTwoSize === true} onChange={handleTwoSize} />
      )}
    </>
  )
}
