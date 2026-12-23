'use client'

import { isNil } from 'lodash-es'
import { Pause, Pencil, Play, Trash2 } from 'lucide-react'

import type { MlxModelView } from '@/core/mlx/installed-model'
import { deleteMlxModel, pauseMlxModel, resumeMlxModel } from '@/lib/api/mlx'
import { formatBytes } from '@/lib/format'
import { confirmAction } from '@/ui/confirm'
import { IconButton } from '@/ui/IconButton'
import { ProgressBar } from '@/ui/ProgressBar'

import { MlxModelExtras } from './MlxModelExtras'
import { MlxModelIcon } from './MlxModelIcon'
import { MlxRowTerms } from './MlxRowTerms'
import type { RunMlxAction } from './use-mlx'

interface MlxModelRowProps {
  model: MlxModelView
  loras: readonly MlxModelView[]
  isBusy: boolean
  onRun: RunMlxAction
  onEdit: (model: MlxModelView) => void
}

function stateText(model: MlxModelView): string {
  const total = formatBytes(model.bytesTotal)

  if (model.state === 'installed') {
    return total
  }

  const moved = `${formatBytes(model.bytesDone)} of ${total}`

  if (model.state === 'paused') {
    return `Paused · ${moved}`
  }

  if (model.state === 'queued') {
    return `Waiting · ${moved}`
  }

  return moved
}

function confirmDelete(model: MlxModelView): Promise<boolean> {
  return confirmAction({
    title: `Delete ${model.name}?`,
    message: `Frees ${formatBytes(model.bytesDone)}. What you made with it stays in History.`,
    confirmLabel: 'Delete',
    cancelLabel: 'Cancel',
    tone: 'danger',
  })
}

/** One model with its size, progress and actions. */
export function MlxModelRow(props: MlxModelRowProps) {
  const { model, isBusy } = props
  const isMoving = model.state === 'downloading' || model.state === 'queued'
  const canResume = model.state === 'paused' || model.state === 'failed'
  const ratio = model.bytesTotal > 0 ? model.bytesDone / model.bytesTotal : 0

  const handlePause = () => {
    void props.onRun(() => {
      return pauseMlxModel(model.id)
    })
  }

  const handleResume = () => {
    void props.onRun(() => {
      return resumeMlxModel(model.id)
    })
  }

  const handleEdit = () => {
    props.onEdit(model)
  }

  const handleDelete = () => {
    void confirmDelete(model).then((isConfirmed) => {
      if (isConfirmed) {
        void props.onRun(() => {
          return deleteMlxModel(model.id)
        })
      }
    })
  }

  return (
    <div
      data-mlx-model={model.id}
      data-mlx-model-state={model.state}
      className="space-y-2 rounded-card glass-control px-4 py-3"
    >
      <div className="flex items-center gap-3">
        <span className="flex w-7 shrink-0 justify-center">
          <MlxModelIcon icon={model.icon} size={18} />
        </span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="truncate text-xs font-semibold text-fg">{model.name}</p>
          <p className="truncate text-xxs text-fg-2">
            {stateText(model)} · {model.repoId}
          </p>
        </div>
        {isMoving && (
          <IconButton label="Pause download" disabled={isBusy} onClick={handlePause}>
            <Pause size={14} aria-hidden />
          </IconButton>
        )}
        {canResume && (
          <IconButton label="Resume download" disabled={isBusy} onClick={handleResume}>
            <Play size={14} aria-hidden />
          </IconButton>
        )}
        <IconButton label="Model settings" disabled={isBusy} onClick={handleEdit}>
          <Pencil size={14} aria-hidden />
        </IconButton>
        <IconButton label="Delete model" disabled={isBusy} onClick={handleDelete}>
          <Trash2 size={14} aria-hidden />
        </IconButton>
      </div>
      {model.state === 'installed' && (
        <MlxModelExtras model={model} loras={props.loras} isBusy={isBusy} onRun={props.onRun} />
      )}
      {isMoving && <ProgressBar value={ratio} label={`${model.name} download progress`} />}
      {!isNil(model.error) && (
        <p role="alert" className="text-xxs text-danger">
          {model.error}
        </p>
      )}
      {model.state === 'failed' && (
        <MlxRowTerms model={model} isBusy={isBusy} onRun={props.onRun} />
      )}
    </div>
  )
}
