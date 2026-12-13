'use client'

import { createPortal } from 'react-dom'

import type { BlurPreviewState } from '@/features/tools/use-blur-preview'

import type { PreviewRect } from './blur-preview-box'
import { BlurDepthScan } from './BlurDepthScan'
import { BlurPreviewContent } from './BlurPreviewContent'

interface BlurPreviewOverlayProps {
  rect: PreviewRect
  preview: BlurPreviewState
  hasAlpha: boolean
  focus: number | null
}

/**
 * Big Blur preview above the prompt bar, under every popover.
 */
export function BlurPreviewOverlay(props: BlurPreviewOverlayProps) {
  const { rect, preview, hasAlpha, focus } = props

  return createPortal(
    <div
      data-blur-preview-overlay
      className="pointer-events-none fixed z-20 overflow-hidden rounded-card glass"
      style={{ left: rect.left, top: rect.top, width: rect.width, height: rect.height }}
    >
      <BlurPreviewContent preview={preview} hasAlpha={hasAlpha} />
      <BlurDepthScan depthUrl={preview.depth} focus={focus} focusDepth={preview.focusDepth} />
    </div>,
    document.body,
  )
}
