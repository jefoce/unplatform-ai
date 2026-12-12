'use client'

import { isNil } from 'lodash-es'

import type { BlurPreviewState } from '@/features/tools/use-blur-preview'
import { AlphaChecker } from '@/ui/AlphaChecker'
import { Spinner } from '@/ui/Spinner'

import type { PreviewBox } from './blur-preview-box'

const BOX_CLASSES = 'relative overflow-hidden rounded-card bg-surface-2'

interface BlurPreviewContentProps {
  preview: BlurPreviewState
  hasAlpha: boolean
  box: PreviewBox
}

/**
 * Preview image or the reason it is unavailable, never an empty box.
 */
export function BlurPreviewContent(props: BlurPreviewContentProps) {
  const { preview, hasAlpha, box } = props

  if (!isNil(preview.error) && isNil(preview.image)) {
    return (
      <div
        data-blur-bar-preview
        style={{ width: box.width, height: box.height }}
        className={BOX_CLASSES}
      >
        <p className="p-3 text-xs text-fg-2">{preview.error}</p>
      </div>
    )
  }

  if (isNil(preview.image)) {
    return (
      <div
        data-blur-bar-preview
        style={{ width: box.width, height: box.height }}
        className={BOX_CLASSES}
      >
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
      className="size-full object-cover"
    />
  )

  let surface = image

  if (hasAlpha) {
    surface = <AlphaChecker className="size-full">{image}</AlphaChecker>
  }

  return (
    <div
      data-blur-bar-preview
      style={{ width: box.width, height: box.height }}
      className={BOX_CLASSES}
    >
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
