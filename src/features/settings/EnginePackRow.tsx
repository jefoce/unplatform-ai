'use client'

import { isNil } from 'lodash-es'

import type { EnginePackView } from '@/core/engines/engine-types'
import { ModelLicenseLink } from '@/features/models/ModelLicenseLink'
import { ModelStateLabel } from '@/features/models/ModelStateLabel'
import { formatBytes } from '@/lib/format'
import { ProgressBar } from '@/ui/ProgressBar'

import { EnginePackActions } from './EnginePackActions'

interface EnginePackRowProps {
  pack: EnginePackView
  onDownload: (id: string) => Promise<void>
  onCancel: (id: string) => Promise<void>
  onDelete: (id: string) => Promise<void>
}

/**
 * One engine pack with its state, progress and actions.
 */
export function EnginePackRow(props: EnginePackRowProps) {
  const { pack } = props
  const isActive = pack.state === 'downloading' || pack.state === 'verifying'
  const ratio = pack.totalBytes > 0 ? pack.bytesOnDisk / pack.totalBytes : 0

  return (
    <div
      data-engine-pack-row=""
      data-engine-pack-state={pack.state}
      className="space-y-2 rounded-card glass-control px-4 py-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex min-w-0 items-baseline gap-1.5 text-xs font-semibold text-fg">
            <span className="truncate">{pack.name}</span>
            <span className="text-xxs font-normal text-fg-3">v{pack.version}</span>
            <ModelStateLabel
              state={pack.state}
              downloadingText={`${formatBytes(pack.bytesOnDisk)} of ${formatBytes(pack.totalBytes)}`}
              className="font-normal"
            />
          </p>
          <p className="flex items-center gap-1.5 text-xxs text-fg-2">
            <span>{formatBytes(pack.totalBytes)}</span>
            <span aria-hidden>·</span>
            <ModelLicenseLink url={pack.license.url} label={pack.license.id} />
          </p>
        </div>
        <EnginePackActions
          pack={pack}
          onDownload={props.onDownload}
          onCancel={props.onCancel}
          onDelete={props.onDelete}
        />
      </div>
      {isActive && <ProgressBar value={ratio} label="Engine pack download progress" />}
      {!isNil(pack.error) && (
        <p role="alert" className="text-xxs text-danger">
          {pack.error}
        </p>
      )}
    </div>
  )
}
