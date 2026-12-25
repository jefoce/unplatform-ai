'use client'

import { type SubmitEvent, useState } from 'react'
import { isNil } from 'lodash-es'

import { CANVAS_EDGE_MAX, CANVAS_EDGE_MIN } from '@/core/editor/canvas-sizes'
import type { PixelSize } from '@/core/media/geometry'
import { Button } from '@/ui/Button'
import { NumberInput } from '@/ui/form/NumberInput'

import { setCanvas } from './canvas-commands'

interface CanvasSizeFormProps {
  size: PixelSize
}

/** Any other size. The sides become even and stay inside the limits. */
export function CanvasSizeForm(props: CanvasSizeFormProps) {
  const [width, setWidth] = useState<number | null>(props.size.width)
  const [height, setHeight] = useState<number | null>(props.size.height)

  const handleSubmit = (event: SubmitEvent<HTMLFormElement>) => {
    event.preventDefault()

    if (!isNil(width) && !isNil(height)) {
      setCanvas({ width, height })
    }
  }

  const limits = { min: CANVAS_EDGE_MIN, max: CANVAS_EDGE_MAX }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex items-center gap-1.5">
      <NumberInput aria-label="Width" value={width} onValueChange={setWidth} {...limits} />
      <span className="text-xs text-fg-3">x</span>
      <NumberInput aria-label="Height" value={height} onValueChange={setHeight} {...limits} />
      <Button type="submit">Set</Button>
    </form>
  )
}
