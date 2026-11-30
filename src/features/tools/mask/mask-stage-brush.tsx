'use client'

import { MaskBrushCursor } from './mask-brush-cursor'
import { MaskBrushPreview } from './mask-brush-preview'

interface MaskStageBrushProps {
  imageWidth: number
  boxWidth: number
  radius: number
  hardness: number
  isBrushCursor: boolean
}

/**
 * Brush size preview and pointer ring, both sized to the fitted stage.
 */
export function MaskStageBrush(props: MaskStageBrushProps) {
  const displayScale = props.boxWidth / props.imageWidth

  return (
    <>
      <MaskBrushPreview
        radius={props.radius}
        hardness={props.hardness}
        displayScale={displayScale}
      />
      <MaskBrushCursor
        radius={props.radius}
        displayScale={displayScale}
        isVisible={props.isBrushCursor}
      />
    </>
  )
}
