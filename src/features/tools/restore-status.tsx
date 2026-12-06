'use client'

import { isNil } from 'lodash-es'

import type { PixelSize } from '@/core/media/geometry'
import { RESTORE_TITLES, restoreDownloadTitle } from '@/core/tools/restore'

import type { RestoreKind } from './restore-rows'
import { ToolDownloadSection } from './tool-download-section'
import type { ToolModelDownload } from './use-tool-model-download'

function resultLabelFor(size: PixelSize | null): string {
  if (isNil(size)) {
    return '—'
  }

  return `${String(size.width)} × ${String(size.height)}`
}

interface RestoreStatusProps {
  kind: RestoreKind
  resultSize: PixelSize | null
  message: string | null
  download: ToolModelDownload
}

/**
 * Restore run message, model download and result size under the picker.
 */
export function RestoreStatus(props: RestoreStatusProps) {
  const { kind, resultSize, message, download } = props

  const neededIds = download.models.map((model) => {
    return model.id
  })

  const downloadTitle = restoreDownloadTitle(neededIds) ?? `Download ${RESTORE_TITLES[kind]} model?`
  const resultLabel = resultLabelFor(resultSize)

  return (
    <>
      {!isNil(message) && (
        <p data-restore-message className="text-xxs text-fg-2">
          {message}
        </p>
      )}

      <ToolDownloadSection title={downloadTitle} download={download} />

      <p className="text-xxs text-fg-3">Result {resultLabel}</p>
    </>
  )
}
