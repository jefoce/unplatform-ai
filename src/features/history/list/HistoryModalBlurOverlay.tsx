'use client'

import { isNil } from 'lodash-es'

import { BlurPreviewLayer } from '@/features/generator/generate/BlurPreviewLayer'
import { useBlurPreviewStore } from '@/features/tools/blur-preview-store'

import { FocusBandOverlay } from './FocusBandOverlay'

interface HistoryModalBlurOverlayProps {
  recordId: string
  stageId: string | null
  blurPreview: string | null
  hasAlpha: boolean
}

/**
 * Blurred preview and its focus dots over the viewer stage.
 * The focus band marks the area being blurred.
 */
export function HistoryModalBlurOverlay(props: HistoryModalBlurOverlayProps) {
  const { recordId, stageId, blurPreview, hasAlpha } = props

  const depth = useBlurPreviewStore((state) => {
    return state.depth
  })

  const focusDepth = useBlurPreviewStore((state) => {
    return state.focusDepth
  })

  const dotsFocus = useBlurPreviewStore((state) => {
    return state.dotsFocus
  })

  if (isNil(blurPreview)) {
    return <FocusBandOverlay recordId={recordId} versionId={stageId} />
  }

  return (
    <>
      <BlurPreviewLayer
        image={blurPreview}
        depth={depth}
        focusDepth={focusDepth}
        focus={dotsFocus}
        hasAlpha={hasAlpha}
        isContain={false}
        className="pointer-events-none absolute inset-0"
      />
      <FocusBandOverlay recordId={recordId} versionId={stageId} />
    </>
  )
}
