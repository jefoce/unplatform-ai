'use client'

import type { ReactNode } from 'react'

import { MediaStage, type StageBackdrop, type StageNav } from '@/ui/MediaStage'

interface ViewerStageProps {
  backdrop: StageBackdrop
  children: ReactNode
  nav?: StageNav
  toolbar?: ReactNode
  stageOverlay?: ReactNode
}

/**
 * Viewer stage shell with the shared rounded frame. Chrome and footers stay in each viewer.
 */
export function ViewerStage(props: ViewerStageProps) {
  const { backdrop, children, nav, toolbar, stageOverlay } = props

  return (
    <MediaStage
      className="rounded-control"
      backdrop={backdrop}
      nav={nav}
      toolbar={toolbar}
      stageOverlay={stageOverlay}
    >
      {children}
    </MediaStage>
  )
}
