'use client'

import { useEffect, useRef, useState } from 'react'
import { isNil } from 'lodash-es'

import type { ModelInstallView } from '@/core/models/model-types'
import { modelDownloadError } from '@/features/models/download-progress'
import { formatBytes } from '@/lib/format'
import { Button } from '@/ui/Button'
import { ProgressBar } from '@/ui/ProgressBar'

const SPEED_SAMPLE_SEC = 0.5

interface DownloadModelRowProps {
  model: ModelInstallView
  onRetry: (modelId: string) => void
}

function ratioOf(model: ModelInstallView): number {
  if (model.totalBytes <= 0) {
    return 0
  }

  return Math.min(1, model.bytesOnDisk / model.totalBytes)
}

function isActiveModel(model: ModelInstallView): boolean {
  return model.state === 'downloading' || model.state === 'verifying'
}

function detailOf(model: ModelInstallView, isActive: boolean): string {
  if (model.state === 'failed') {
    return 'Failed'
  }

  if (model.state === 'installed') {
    return 'Installed'
  }

  if (isActive) {
    return `${formatBytes(model.bytesOnDisk)} of ${formatBytes(model.totalBytes)}`
  }

  return 'Waiting'
}

function phaseLabelOf(model: ModelInstallView): string {
  if (model.state === 'verifying') {
    return 'Verifying'
  }

  return 'Downloading'
}

/**
 * One model download with live bytes, speed and a per-model retry.
 */
export function DownloadModelRow(props: DownloadModelRowProps) {
  const { model } = props
  const isActive = isActiveModel(model)
  const previous = useRef({ bytes: model.bytesOnDisk, at: 0 })
  const [speed, setSpeed] = useState(0)

  useEffect(() => {
    const now = Date.now()

    if (previous.current.at === 0) {
      previous.current = { bytes: model.bytesOnDisk, at: now }

      return
    }

    const elapsedSec = (now - previous.current.at) / 1000
    const delta = model.bytesOnDisk - previous.current.bytes

    if (elapsedSec >= SPEED_SAMPLE_SEC && delta > 0) {
      setSpeed(delta / elapsedSec)
    }

    previous.current = { bytes: model.bytesOnDisk, at: now }
  }, [model.bytesOnDisk])

  const percent = Math.round(ratioOf(model) * 100)
  const error = modelDownloadError(model)
  const detail = detailOf(model, isActive)
  const isErrorShown = !isNil(error)
  const isSpeedShown = speed > 0
  const valueLabel = isActive ? `${String(percent)}%` : detail

  const handleRetry = () => {
    props.onRetry(model.id)
  }

  return (
    <li data-download-row={model.id} className="space-y-1">
      <div className="flex items-baseline justify-between gap-3">
        <span className="truncate text-xs text-fg">{model.title}</span>
        <span className="shrink-0 text-xs text-fg-2 tabular-nums">{valueLabel}</span>
      </div>

      {isActive && (
        <div className="space-y-1">
          <ProgressBar value={ratioOf(model)} label={`${model.title} download progress`} />
          <div className="flex items-baseline justify-between gap-2 text-xxs text-fg-3">
            <span>{phaseLabelOf(model)}</span>
            <span className="tabular-nums">
              {detail}
              {isSpeedShown && ` · ${formatBytes(speed)}/s`}
            </span>
          </div>
        </div>
      )}

      {!isActive && model.state === 'installed' && <p className="text-xxs text-fg-2">Installed</p>}

      {isErrorShown && (
        <div className="flex items-center justify-between gap-2">
          <p role="alert" className="text-xxs text-danger">
            {error}
          </p>
          <Button size="sm" variant="soft" onClick={handleRetry}>
            Retry
          </Button>
        </div>
      )}
    </li>
  )
}
