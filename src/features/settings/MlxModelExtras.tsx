'use client'

import { isEmpty } from 'lodash-es'
import { Plus } from 'lucide-react'

import { type MlxModelView, UNKNOWN_BASE } from '@/core/mlx/installed-model'
import { modelPresetOf } from '@/core/mlx/model-options'
import { HAS_LOCAL_PRESETS } from '@/core/presets/common/local-options'
import { useBoolean } from '@/lib/use-boolean'
import { Button } from '@/ui/Button'

import { MlxBundleButton } from './MlxBundleButton'
import { MlxLoraModal } from './MlxLoraModal'
import { MlxLoraRow } from './MlxLoraRow'
import { MlxPresetList } from './MlxPresetList'
import type { RunMlxAction } from './use-mlx'

interface MlxModelExtrasProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  isBusy: boolean
  onRun: RunMlxAction
}

/** LoRAs of one installed model, under its row. */
export function MlxModelExtras(props: MlxModelExtrasProps) {
  const { model, loras, isBusy } = props
  const loraModal = useBoolean(false)
  const hasLoras = modelPresetOf(model.base)?.hasLoras === true
  const isUnset = model.base === UNKNOWN_BASE

  if (!isUnset && !hasLoras) {
    return null
  }

  return (
    <div className="space-y-2 border-t border-divider pt-2">
      {isUnset && (
        <p className="pl-10 text-xxs text-amber">
          Not in the model picker yet. Click the pencil and choose how to run it.
        </p>
      )}
      {!isEmpty(loras) && (
        <ul className="space-y-1.5">
          {loras.map((lora) => {
            return <MlxLoraRow key={lora.id} lora={lora} isBusy={isBusy} onRun={props.onRun} />
          })}
        </ul>
      )}
      {HAS_LOCAL_PRESETS && !isUnset && (
        <MlxPresetList model={model} loras={loras} isBusy={isBusy} onRun={props.onRun} />
      )}
      <MlxBundleButton model={model} loras={loras} isBusy={isBusy} onRun={props.onRun} />
      {hasLoras && (
        <Button size="sm" variant="ghost" className="ml-7" disabled={isBusy} onClick={loraModal.on}>
          <Plus size={14} aria-hidden />
          Add LoRA
        </Button>
      )}
      {loraModal.value && (
        <MlxLoraModal model={model} loras={loras} onClose={loraModal.off} onRun={props.onRun} />
      )}
    </div>
  )
}
