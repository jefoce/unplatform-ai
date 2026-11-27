'use client'

import { isNil } from 'lodash-es'

import type { ModelInstallView } from '@/core/models/model-types'
import { formatBytes } from '@/lib/format'
import { ProgressBar } from '@/ui/ProgressBar'

const BYTE_PAIR = /(\d+) bytes free, (\d+) bytes needed/

interface DownloadProgressProps {
  model: ModelInstallView
  actionError: string | null
}

/**
 * Plain words for a failed model install, or null when it did not fail.
 */
export function modelDownloadError(model: ModelInstallView): string | null {
  if (model.state !== 'failed') {
    return null
  }

  if (model.errorKind === 'no-space') {
    const match = model.error?.match(BYTE_PAIR)

    if (!isNil(match) && !isNil(match[1]) && !isNil(match[2])) {
      return `Not enough disk space. ${formatBytes(Number(match[1]))} free, ${formatBytes(Number(match[2]))} needed.`
    }

    return 'Not enough disk space on this drive.'
  }

  if (model.errorKind === 'checksum') {
    return 'The downloaded file did not match. Try again.'
  }

  if (model.errorKind === 'network') {
    return 'Could not reach Hugging Face. Check your connection and try again.'
  }

  return model.error ?? 'Download failed.'
}

export function DownloadProgress(props: DownloadProgressProps) {
  const { model, actionError } = props
  const isActive = model.state === 'downloading' || model.state === 'verifying'
  const ratio = model.totalBytes > 0 ? model.bytesOnDisk / model.totalBytes : 0
  const phaseLabel = model.state === 'verifying' ? 'Verifying' : 'Downloading'
  const error = actionError ?? modelDownloadError(model)

  return (
    <>
      {isActive && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xxs text-fg-2">
            <span>{phaseLabel}</span>
            <span>
              {formatBytes(model.bytesOnDisk)} of {formatBytes(model.totalBytes)}
            </span>
          </div>
          <ProgressBar value={ratio} label="Model download progress" />
        </div>
      )}
      {!isNil(error) && (
        <p role="alert" className="text-xxs text-danger">
          {error}
        </p>
      )}
    </>
  )
}
