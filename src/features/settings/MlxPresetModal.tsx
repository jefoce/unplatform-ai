'use client'

import { type ChangeEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { MLX_NAME_MAX, type MlxSize, type MlxUserPreset } from '@/core/mlx/user-preset'
import { cn } from '@/lib/cn'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'
import { Field } from '@/ui/form/Field'
import { Input } from '@/ui/form/Input'
import { Modal } from '@/ui/Modal'

import { presetError, presetMemory, snappedPreset } from './mlx-preset-draft'
import { MlxPresetSettings } from './MlxPresetSettings'
import { MlxPresetSize } from './MlxPresetSize'

interface MlxPresetModalProps {
  model: MlxModelView
  preset: MlxUserPreset
  memoryLimitBytes: number
  onSave: (preset: MlxUserPreset) => Promise<boolean>
  onClose: () => void
}

/** Size, steps and guidance of one preset, with the memory a run takes. */
export function MlxPresetModal(props: MlxPresetModalProps) {
  const { model } = props
  const [draft, setDraft] = useState(props.preset)
  const saving = useBoolean(false)
  const preset = snappedPreset(draft, model)
  const error = presetError(preset, model)
  const memory = presetMemory({ preset, model, limitBytes: props.memoryLimitBytes })

  const handleOpenChange = (isOpen: boolean) => {
    if (!isOpen) {
      props.onClose()
    }
  }

  const handleNameChange = (event: ChangeEvent<HTMLInputElement>) => {
    setDraft({ ...draft, name: event.target.value })
  }

  const handleSizeChange = (size: MlxSize | null) => {
    setDraft({ ...draft, size })
  }

  const handleSettingsChange = (settings: Pick<MlxUserPreset, 'steps' | 'guidance'>) => {
    setDraft({ ...draft, ...settings })
  }

  const handleSave = () => {
    saving.on()

    void props.onSave(preset).then((isDone) => {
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
      className="w-[min(440px,90vw)] space-y-4 p-6"
    >
      <h2 className="text-sm font-semibold text-fg">Preset for {model.name}</h2>
      <Field label="Name" hint="Shown in the model picker.">
        <Input value={draft.name} maxLength={MLX_NAME_MAX} onChange={handleNameChange} />
      </Field>
      <MlxPresetSize model={model} size={draft.size} onChange={handleSizeChange} />
      <MlxPresetSettings
        base={model.base}
        steps={draft.steps}
        guidance={draft.guidance}
        onChange={handleSettingsChange}
      />
      {!isNil(memory) && (
        <p
          data-mlx-preset-memory
          className={cn('text-xxs text-fg-2', memory.isTooMuch && 'text-danger')}
        >
          {memory.text}
        </p>
      )}
      {!isNil(error) && (
        <p role="alert" className="text-xxs text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <Button size="sm" variant="ghost" onClick={props.onClose}>
          Cancel
        </Button>
        <Button
          size="sm"
          variant="primary"
          disabled={!isNil(error) || saving.value}
          onClick={handleSave}
        >
          Save
        </Button>
      </div>
    </Modal>
  )
}
