'use client'

import { isNil } from 'lodash-es'

import type { MaskAreaRect } from '@/core/mask/areas'

interface MaskDragOutlineProps {
  rect: MaskAreaRect | null
}

/**
 * Thin outline of a layer's painted mask area, shown only while it drags.
 */
export function MaskDragOutline(props: MaskDragOutlineProps) {
  if (isNil(props.rect)) {
    return null
  }

  return (
    <div
      data-mask-drag-outline
      className="pointer-events-none absolute z-30 border border-accent"
      style={{
        left: `${String(props.rect.x * 100)}%`,
        top: `${String(props.rect.y * 100)}%`,
        width: `${String(props.rect.w * 100)}%`,
        height: `${String(props.rect.h * 100)}%`,
      }}
    />
  )
}
