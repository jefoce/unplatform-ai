'use client'

import { useContext } from 'react'

import { MaskBrushCursor } from './mask-brush-cursor'
import { MaskBrushPreview } from './mask-brush-preview'
import { MaskDisplayScaleContext } from './mask-display-scale'

interface MaskStageBrushProps {
  radius: number
  hardness: number
  isBrushCursor: boolean
}

/**
 * Brush size preview and pointer ring, both sized to the fitted stage.
 */
export function MaskStageBrush(props: MaskStageBrushProps) {
  const displayScale = useContext(MaskDisplayScaleContext)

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
