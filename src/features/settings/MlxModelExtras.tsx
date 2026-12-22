'use client'

import { isEmpty } from 'lodash-es'
import { Plus, SlidersHorizontal } from 'lucide-react'

import { type MlxModelView, UNKNOWN_BASE } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'

import { MlxLoraModal } from './MlxLoraModal'
import { MlxLoraRow } from './MlxLoraRow'
import { MlxPresetList } from './MlxPresetList'
import { MlxSettingsModal } from './MlxSettingsModal'
import type { RunMlxAction } from './use-mlx'

interface MlxModelExtrasProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  memoryLimitBytes: number
  isBusy: boolean
  onRun: RunMlxAction
}

/** LoRAs, presets and settings of one installed model. */
export function MlxModelExtras(props: MlxModelExtrasProps) {
  const { model, loras, isBusy } = props
  const settings = useBoolean(false)
  const loraModal = useBoolean(false)
  const hasLoras = modelPresetOf(model.base)?.hasLoras === true
  const isUnset = model.base === UNKNOWN_BASE

  return (
    <div className="space-y-2">
      {isUnset && (
        <p className="pl-10 text-xxs text-amber">
          Not in the model picker yet. Open Settings and choose how to run it.
        </p>
      )}
      {!isEmpty(loras) && (
        <ul className="space-y-1.5">
          {loras.map((lora) => {
            return <MlxLoraRow key={lora.id} lora={lora} isBusy={isBusy} onRun={props.onRun} />
          })}
        </ul>
      )}
      {!isUnset && (
        <MlxPresetList model={model} loras={loras} isBusy={isBusy} onRun={props.onRun} />
      )}
      <div className="flex gap-1 pl-7">
        <Button size="sm" variant="ghost" disabled={isBusy} onClick={settings.on}>
          <SlidersHorizontal size={14} aria-hidden />
          Settings
        </Button>
        {hasLoras && (
          <Button size="sm" variant="ghost" disabled={isBusy} onClick={loraModal.on}>
            <Plus size={14} aria-hidden />
            Add LoRA
          </Button>
        )}
      </div>
      {settings.value && (
        <MlxSettingsModal
          model={model}
          memoryLimitBytes={props.memoryLimitBytes}
          onClose={settings.off}
          onRun={props.onRun}
        />
      )}
      {loraModal.value && (
        <MlxLoraModal model={model} onClose={loraModal.off} onRun={props.onRun} />
      )}
    </div>
  )
}
