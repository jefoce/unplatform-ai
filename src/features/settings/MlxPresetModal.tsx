'use client'

import { type ChangeEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { modelSizes } from '@/core/mlx/model-variant'
import type { MlxRunSettings } from '@/core/mlx/run-settings'
import { MLX_NAME_MAX, type MlxUserPreset } from '@/core/mlx/user-preset'
import type { LocalLora } from '@/core/schemas/local-run'
import { useBoolean } from '@/lib/use-boolean'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Modal } from '@/ui/Modal'
import { ModalActions } from '@/ui/ModalActions'

import { presetError } from './mlx-preset-draft'
import { MlxChoiceField } from './MlxChoiceField'
import { MlxPresetLoras } from './MlxPresetLoras'
import { MlxPresetSettings } from './MlxPresetSettings'

const KEEP = 'keep'

interface MlxPresetModalProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  preset: MlxUserPreset
  onSave: (preset: MlxUserPreset) => Promise<boolean>
  onClose: () => void
}

/** A saved resolution, LoRA mix and settings of one model. */
export function MlxPresetModal(props: MlxPresetModalProps) {
  const { model, loras } = props
  const [draft, setDraft] = useState(props.preset)
  const saving = useBoolean(false)
  const error = presetError(draft, model)

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDraft({ ...draft, name: event.target.value })
  }

  const handleResolutionChange = (value: string) => {
    const resolution = value === KEEP ? null : value

    setDraft({ ...draft, resolution })
  }

  const handleLorasChange = (next: LocalLora[]) => {
    setDraft({ ...draft, loras: next })
  }

  const handleSettingsChange = (settings: MlxRunSettings) => {
    setDraft({ ...draft, ...settings })
  }

  const handleSave = () => {
    saving.on()

    void props.onSave(draft).then((isDone) => {
      saving.off()

      if (isDone) {
        props.onClose()
      }
    })
  }

  return (
    <Modal
      open
      onOpenChange={handleOpenChange}
      label="Model preset"
      className="max-h-[85vh] w-[min(460px,90vw)] space-y-4 overflow-y-auto p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Preset for {model.name}</h2>
      <Field label="Name" hint="Shown in the Preset menu of the tab.">
        <Input value={draft.name} maxLength={MLX_NAME_MAX} onChange={handleNameChange} />
      </Field>
      <MlxChoiceField
        label="Resolution"
        options={[KEEP, ...Object.keys(modelSizes(model))]}
        labels={{ [KEEP]: 'Keep the one in the tab' }}
        value={draft.resolution ?? KEEP}
        onChange={handleResolutionChange}
      />
      <MlxPresetLoras loras={loras} value={draft.loras} onChange={handleLorasChange} />
      <MlxPresetSettings
        base={model.base}
        settings={draft}
        inherited={model.settings}
        onChange={handleSettingsChange}
      />
      {!isNil(error) && (
        <p role="alert" className="text-xxs text-danger">
          {error}
        </p>
      )}
      <ModalActions
        confirmLabel="Save"
        disabled={!isNil(error) || saving.value}
        onCancel={props.onClose}
        onConfirm={handleSave}
      />
    </Modal>
  )
}
