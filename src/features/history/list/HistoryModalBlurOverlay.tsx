'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { AlphaChecker } from '@/ui/AlphaChecker'

import { FocusBandOverlay } from './FocusBandOverlay'

interface HistoryModalBlurOverlayProps {
  recordId: string
  stageId: string | null
  blurPreview: string | null
  hasAlpha: boolean
}

/**
 * Blurred preview and its alpha checker over the viewer stage.
 * The focus band marks the area being blurred.
 */
export function HistoryModalBlurOverlay(props: HistoryModalBlurOverlayProps) {
  const { recordId, stageId, blurPreview, hasAlpha } = props

  if (isNil(blurPreview)) {
    return <FocusBandOverlay recordId={recordId} versionId={stageId} />
  }

  const blurImage = (
    // eslint-disable-next-line @next/next/no-img-element -- The preview is a data URL sized by the server.
    <img
      src={blurPreview}
      alt=""
      data-blur-preview
      className="pointer-events-none absolute inset-0 size-full object-cover"
    />
  )

  let content: ReactNode = blurImage

  if (hasAlpha) {
    content = (
      <AlphaChecker className="pointer-events-none absolute inset-0">{blurImage}</AlphaChecker>
    )
  }

  return (
    <>
      {content}
      <FocusBandOverlay recordId={recordId} versionId={stageId} />
    </>
  )
}
