'use client'

import { isNil } from 'lodash-es'

import type { BlurPreviewState } from '@/features/tools/blur-preview-state'
import { Spinner } from '@/ui/Spinner'

import { BlurPreviewLayer } from './BlurPreviewLayer'

const BOX_CLASSES = 'relative grid size-full place-items-center overflow-hidden rounded-card'

interface BlurPreviewContentProps {
  preview: BlurPreviewState
  focus: number | null
  hasAlpha: boolean
}

/**
 * Preview image fitted and centred, or the reason it is unavailable.
 */
export function BlurPreviewContent(props: BlurPreviewContentProps) {
  const { preview, focus, hasAlpha } = props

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

  return (
    <div data-blur-bar-preview className={BOX_CLASSES}>
      <BlurPreviewLayer
        image={preview.image}
        depth={preview.depth}
        focusDepth={preview.focusDepth}
        focus={focus}
        hasAlpha={hasAlpha}
        isContain
      />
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
