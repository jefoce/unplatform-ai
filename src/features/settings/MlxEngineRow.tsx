'use client'

import { isNil } from 'lodash-es'

import type { MlxEngineState, MlxEngineView } from '@/core/mlx/installed-model'
import { installMlxEngine, removeMlxEngine } from '@/lib/api/mlx'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'
import { confirmAction } from '@/ui/confirm'
import { ProgressBar } from '@/ui/ProgressBar'

import type { RunMlxAction } from './use-mlx'

interface MlxEngineRowProps {
  engine: MlxEngineView
  isBusy: boolean
  onRun: RunMlxAction
  onAdd: () => void
}

const STATE_TEXT = {
  unsupported: '',
  absent: 'Not installed',
  installing: 'Installing...',
  failed: 'Install failed',
  installed: 'Installed',
} satisfies Record<MlxEngineState, string>

/** The engine itself: install, remove, and the way to add a model. */
export function MlxEngineRow(props: MlxEngineRowProps) {
  const { engine, isBusy } = props
  const isInstalled = engine.state === 'installed'
  const isDownloading = engine.state === 'installing' && engine.bytesDone > 0
  const canInstall = engine.state === 'absent' || engine.state === 'failed'

  const handleInstall = () => {
    void props.onRun(installMlxEngine)
  }

  const handleRemove = () => {
    void confirmAction({
      title: 'Remove the engine?',
      message: 'Your downloaded models stay on disk and work again after a new install.',
      confirmLabel: 'Remove',
      cancelLabel: 'Cancel',
      tone: 'danger',
    }).then((isConfirmed) => {
      if (isConfirmed) {
        void props.onRun(removeMlxEngine)
      }
    })
  }

  return (
    <div
      data-mlx-engine-state={engine.state}
      className="space-y-2 rounded-card glass-control px-4 py-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex items-baseline gap-1.5 text-xs font-semibold text-fg">
            Apple Silicon (MLX)
            <span className="text-xxs font-normal text-fg-3">v{engine.version}</span>
          </p>
          <p className="text-xxs text-fg-2">
            {STATE_TEXT[engine.state]} · {formatBytes(engine.bytesTotal)} · AGPL-3.0
          </p>
        </div>
        <div className="flex shrink-0 gap-2">
          {canInstall && (
            <Button size="sm" variant="soft" loading={isBusy} onClick={handleInstall}>
              Download
            </Button>
          )}
          {isInstalled && (
            <>
              <Button size="sm" variant="soft" onClick={props.onAdd}>
                Add model
              </Button>
              <Button size="sm" variant="danger" loading={isBusy} onClick={handleRemove}>
                Remove
              </Button>
            </>
          )}
        </div>
      </div>
      {isDownloading && (
        <ProgressBar
          value={engine.bytesDone / Math.max(engine.bytesTotal, 1)}
          label="Engine download progress"
        />
      )}
      {!isNil(engine.reason) && (
        <p role="alert" className="text-xxs text-danger">
          {engine.reason}
        </p>
      )}
    </div>
  )
}
