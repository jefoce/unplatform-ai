'use client'

import { isNil } from 'lodash-es'

import type { BlurPreviewState } from '@/features/tools/use-blur-preview'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { Spinner } from '@/ui/Spinner'

const BOX_CLASSES = 'relative grid size-full place-items-center overflow-hidden rounded-card'

interface BlurPreviewContentProps {
  preview: BlurPreviewState
  hasAlpha: boolean
}

/**
 * Preview image fitted and centred, or the reason it is unavailable.
 */
export function BlurPreviewContent(props: BlurPreviewContentProps) {
  const { preview, hasAlpha } = props

  if (!isNil(preview.error) && isNil(preview.image)) {
    return (
      <div data-blur-bar-preview className={BOX_CLASSES}>
        <p className="p-3 text-xs text-fg-2">{preview.error}</p>
      </div>
    )
  }

  if (isNil(preview.image)) {
    return (
      <div data-blur-bar-preview className={BOX_CLASSES}>
        <span className="grid size-full place-items-center" data-blur-bar-preview-spinner>
          <Spinner />
        </span>
      </div>
    )
  }

  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server.
    <img
      src={preview.image}
      alt=""
      data-blur-bar-preview-image
      className="max-h-full max-w-full object-contain"
    />
  )

  let surface = image

  if (hasAlpha) {
    surface = <AlphaChecker className="max-h-full max-w-full">{image}</AlphaChecker>
  }

  return (
    <div data-blur-bar-preview className={BOX_CLASSES}>
      {surface}
      {preview.isRunning && (
        <span
          data-blur-bar-preview-spinner
          className="absolute inset-0 grid place-items-center bg-page/30"
        >
          <Spinner />
        </span>
      )}
    </div>
  )
}
