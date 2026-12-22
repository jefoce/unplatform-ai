'use client'

import { useState } from 'react'
import { isEmpty, isNil } from 'lodash-es'
import { Plus } from 'lucide-react'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { MLX_PRESETS_MAX, type MlxUserPreset } from '@/core/mlx/user-preset'
import { saveMlxPresets } from '@/lib/api/mlx'
import { Button } from '@/ui/Button'
import { confirmAction } from '@/ui/confirm'

import { newMlxPreset } from './mlx-preset-draft'
import { MlxPresetModal } from './MlxPresetModal'
import { MlxPresetRow } from './MlxPresetRow'
import type { RunMlxAction } from './use-mlx'

interface MlxPresetListProps {
  model: MlxModelView
  memoryLimitBytes: number
  isBusy: boolean
  onRun: RunMlxAction
}

/** The list with this preset changed, or added when it is new. */
function withPreset(presets: readonly MlxUserPreset[], preset: MlxUserPreset): MlxUserPreset[] {
  const index = presets.findIndex((item) => {
    return item.id === preset.id
  })

  if (index === -1) {
    return [...presets, preset]
  }

  return presets.with(index, preset)
}

/** The user's presets of one model. Each is its own entry in the model picker. */
export function MlxPresetList(props: MlxPresetListProps) {
  const { model, isBusy } = props
  const [edited, setEdited] = useState<MlxUserPreset | null>(null)

  const save = (presets: MlxUserPreset[]): Promise<boolean> => {
    return props.onRun(() => {
      return saveMlxPresets(model.id, { presets })
    })
  }

  const handleAdd = () => {
    setEdited(newMlxPreset(model))
  }

  const handleClose = () => {
    setEdited(null)
  }

  const handleSave = (preset: MlxUserPreset): Promise<boolean> => {
    return save(withPreset(model.presets, preset))
  }

  const handleDelete = (preset: MlxUserPreset) => {
    void confirmAction({
      title: `Delete ${preset.name}?`,
      message: 'The model stays. What you made with this preset stays in History.',
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        void save(
          model.presets.filter((item) => {
            return item.id !== preset.id
          }),
        )
      }
    })
  }

  return (
    <div className="space-y-2">
      {!isEmpty(model.presets) && (
        <ul className="space-y-1.5">
          {model.presets.map((preset) => {
            return (
              <MlxPresetRow
                key={preset.id}
                preset={preset}
                isBusy={isBusy}
                onEdit={setEdited}
                onDelete={handleDelete}
              />
            )
          })}
        </ul>
      )}
      {model.presets.length < MLX_PRESETS_MAX && (
        <Button size="sm" variant="ghost" className="ml-7" disabled={isBusy} onClick={handleAdd}>
          <Plus size={14} aria-hidden />
          Add preset
        </Button>
      )}
      {!isNil(edited) && (
        <MlxPresetModal
          model={model}
          preset={edited}
          memoryLimitBytes={props.memoryLimitBytes}
          onSave={handleSave}
          onClose={handleClose}
        />
      )}
    </div>
  )
}
