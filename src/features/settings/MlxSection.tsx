'use client'

import { useState } from 'react'
import { isEmpty, isNil, partition } from 'lodash-es'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { useBoolean } from '@/lib/use-boolean'

import { MlxAddModal } from './MlxAddModal'
import { MlxEditModal } from './MlxEditModal'
import { MlxEngineRow } from './MlxEngineRow'
import { MlxMemoryLimit } from './MlxMemoryLimit'
import { MlxModelRow } from './MlxModelRow'
import { useMlx } from './use-mlx'

/**
 * The Apple Silicon engine and its models. Renders nothing on other computers.
 */
export function MlxSection() {
  const mlx = useMlx()
  const addModal = useBoolean(false)
  const [edited, setEdited] = useState<MlxModelView | null>(null)
  const { status } = mlx

  const handleEditClose = () => {
    setEdited(null)
  }

  if (isNil(status) || status.engine.state === 'unsupported') {
    return null
  }

  const isInstalled = status.engine.state === 'installed'

  const [loras, models] = partition(status.models, (item) => {
    return !isNil(item.lora)
  })

  return (
    <section data-mlx-section className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-xs font-semibold tracking-wide text-fg-2 uppercase">On this Mac</h3>
        <p className="text-xxs text-fg-3">
          Runs MLX models from Hugging Face on Apple Silicon. Free and offline after the download.
        </p>
      </div>
      <MlxEngineRow
        engine={status.engine}
        isBusy={mlx.isRunning}
        onRun={mlx.run}
        onAdd={addModal.on}
      />
      {isInstalled && <MlxMemoryLimit status={status} onRun={mlx.run} />}
      {isInstalled && isEmpty(models) && <p className="text-xxs text-fg-3">No models yet.</p>}
      {isInstalled &&
        models.map((model) => {
          const own = loras.filter((lora) => {
            return lora.lora?.base.toLowerCase() === model.base.toLowerCase()
          })

          return (
            <MlxModelRow
              key={model.id}
              model={model}
              loras={own}
              isBusy={mlx.isRunning}
              onRun={mlx.run}
              onEdit={setEdited}
            />
          )
        })}
      <MlxAddModal
        installed={models}
        loras={loras}
        isOpen={addModal.value}
        onOpenChange={addModal.set}
        onRun={mlx.run}
      />
      <MlxEditModal
        model={edited}
        loras={loras}
        memoryLimitBytes={status.memoryLimitBytes}
        onClose={handleEditClose}
        onRun={mlx.run}
      />
    </section>
  )
}
