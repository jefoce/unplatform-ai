'use client'

import { isNil } from 'lodash-es'

import { ToolDownloadSection } from './tool-download-section'
import type { ToolModelDownload } from './use-tool-model-download'

interface RestoreStatusProps {
  message: string | null
  downloadTitle: string
  download: ToolModelDownload
  resultLabel: string
}

/**
 * Restore run message, model download and result size under the picker.
 */
export function RestoreStatus(props: RestoreStatusProps) {
  const { message, downloadTitle, download, resultLabel } = props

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
