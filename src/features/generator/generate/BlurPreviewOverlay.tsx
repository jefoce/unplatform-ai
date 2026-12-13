'use client'

import { createPortal } from 'react-dom'

import { type BlurPreviewState } from '@/features/tools/use-blur-preview'

import type { PreviewRect } from './blur-preview-box'
import { BlurPreviewContent } from './BlurPreviewContent'

interface BlurPreviewOverlayProps {
  rect: PreviewRect
  preview: BlurPreviewState
  hasAlpha: boolean
}

/**
 * Fixed glass box over the feed, below the options popover and above the bar.
 */
export function BlurPreviewOverlay(props: BlurPreviewOverlayProps) {
  const { rect, preview, hasAlpha } = props

  return createPortal(
    <div
      data-blur-preview-overlay
      className="pointer-events-none fixed z-20 rounded-card glass p-1"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
    >
      <BlurPreviewContent preview={preview} hasAlpha={hasAlpha} />
    </div>,
    document.body,
  )
}
