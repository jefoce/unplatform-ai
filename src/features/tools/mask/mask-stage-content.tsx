'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import { RetryImage } from '@/ui/RetryImage'

import { MaskBrushPreview } from './mask-brush-preview'
import { MaskDropGhost } from './mask-drop-ghost'
import type { StageBox } from './mask-stage-box'
import type { GhostRect } from './use-stage-drop'

interface MaskStageContentProps {
  box: StageBox
  imageSrc: string
  transform: string
  displayScale: number
  radius: number
  hardness: number
  ghost: GhostRect | null
  children: ReactNode
}

/**
 * Fitted image box that carries the one stage transform.
 * The image, the mask layers and the drop ghost share it.
 */
export function MaskStageContent(props: MaskStageContentProps) {
  const { box, imageSrc, transform, displayScale, radius, hardness, ghost, children } = props

  return (
    <div
      data-mask-image
      data-mask-image-box
      data-mask-stage-content
      className="absolute"
      style={{
        left: box.left,
        top: box.top,
        width: box.width,
        height: box.height,
        transform,
      }}
    >
      <RetryImage
        src={imageSrc}
        alt=""
        aria-hidden
        draggable={false}
        className="pointer-events-none size-full object-fill"
      />
      {children}
      <MaskBrushPreview radius={radius} hardness={hardness} displayScale={displayScale} />
      {!isNil(ghost) && <MaskDropGhost ghost={ghost} />}
    </div>
  )
}
