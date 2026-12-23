'use client'

import { isNil } from 'lodash-es'
import { Play, Trash2 } from 'lucide-react'

import { repoLabelOf } from '@/core/mlx/civitai'
import type { MlxModelView } from '@/core/mlx/installed-model'
import { deleteMlxModel, resumeMlxModel } from '@/lib/api/mlx'
import { formatBytes } from '@/lib/format'
import { confirmAction } from '@/ui/confirm'
import { IconButton } from '@/ui/IconButton'
import { ProgressBar } from '@/ui/ProgressBar'

import { MlxRowTerms } from './MlxRowTerms'
import type { RunMlxAction } from './use-mlx'

interface MlxLoraRowProps {
  lora: MlxModelView
  isBusy: boolean
  onRun: RunMlxAction
}

/** One LoRA of a model, with its download. */
export function MlxLoraRow(props: MlxLoraRowProps) {
  const { lora, isBusy } = props
  const isMoving = lora.state === 'downloading' || lora.state === 'queued'
  const canResume = lora.state === 'paused' || lora.state === 'failed'

  const handleResume = () => {
    void props.onRun(() => {
      return resumeMlxModel(lora.id)
    })
  }

  const handleDelete = () => {
    void confirmAction({
      title: `Delete ${lora.name}?`,
      message: `Frees ${formatBytes(lora.bytesDone)}. Presets that use this LoRA stop working until you change them.`,
      confirmLabel: 'Delete',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        void props.onRun(() => {
          return deleteMlxModel(lora.id)
        })
      }
    })
  }

  return (
    <li data-mlx-lora={lora.id} className="space-y-1 pl-10">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-fg">{lora.name}</p>
          <p className="truncate text-xxs text-fg-2">
            LoRA · {formatBytes(lora.bytesTotal)} · {repoLabelOf(lora.repoId)}
          </p>
        </div>
        {canResume && (
          <IconButton label={`Resume ${lora.name}`} disabled={isBusy} onClick={handleResume}>
            <Play size={14} aria-hidden />
          </IconButton>
        )}
        <IconButton label={`Delete LoRA ${lora.name}`} disabled={isBusy} onClick={handleDelete}>
          <Trash2 size={14} aria-hidden />
        </IconButton>
      </div>
      {isMoving && (
        <ProgressBar
          value={lora.bytesDone / Math.max(lora.bytesTotal, 1)}
          label={`${lora.name} download progress`}
        />
      )}
      {!isNil(lora.error) && (
        <p role="alert" className="text-xxs text-danger">
          {lora.error}
        </p>
      )}
      {lora.state === 'failed' && <MlxRowTerms model={lora} isBusy={isBusy} onRun={props.onRun} />}
    </li>
  )
}
