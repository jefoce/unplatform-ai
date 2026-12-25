'use client'

import { isNil } from 'lodash-es'
import { Frame } from 'lucide-react'

import { CANVAS_SHAPES, canvasShapeOf } from '@/core/editor/canvas-sizes'
import type { EditorProject } from '@/core/editor/types'
import { Button } from '@/ui/Button'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { RatioIcon } from '@/ui/RatioIcon'

import { changeBackground, clipCanvas, setCanvas } from './canvas-commands'
import { CanvasShapeTile } from './CanvasShapeTile'
import { CanvasSizeForm } from './CanvasSizeForm'
import { SECTION_TITLE_CLASSES } from './editor-classes'
import { useEditorStore } from './editor-store'
import { ColorField } from './panel/ColorField'

interface CanvasMenuProps {
  project: EditorProject
}

/** Shape, size and background of the canvas. */
export function CanvasMenu(props: CanvasMenuProps) {
  const { project } = props
  const { width, height } = project.size
  const shape = canvasShapeOf(project.size)
  const label = shape ?? `${width} x ${height}`

  const clipSize = useEditorStore((state) => {
    return clipCanvas(project, state.selectedId)
  })

  const handleMatch = () => {
    if (!isNil(clipSize)) {
      setCanvas(clipSize)
    }
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip size="md" data-canvas-menu aria-label={`Canvas: ${label}`}>
          <RatioIcon ratio={`${width}:${height}`} />
          {label}
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3 p-3">
        <h3 className={SECTION_TITLE_CLASSES}>Canvas</h3>
        <div role="radiogroup" aria-label="Canvas" className="grid grid-cols-4 gap-1.5">
          {CANVAS_SHAPES.map((entry) => {
            return <CanvasShapeTile key={entry} shape={entry} isActive={entry === shape} />
          })}
        </div>
        <CanvasSizeForm key={`${width}x${height}`} size={project.size} />
        <Button disabled={isNil(clipSize)} onClick={handleMatch} data-canvas-match>
          <Frame size={14} aria-hidden />
          Match the clip
        </Button>
        <h3 className={SECTION_TITLE_CLASSES}>Background</h3>
        <ColorField label="Background" value={project.background} onChange={changeBackground} />
      </PopoverContent>
    </Popover>
  )
}
