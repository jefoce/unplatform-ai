'use client'

import { CANVAS_SHAPES, canvasShapeOf } from '@/core/editor/canvas-sizes'
import type { EditorProject } from '@/core/editor/types'
import { Chip } from '@/ui/Chip'
import { Popover, PopoverContent, PopoverTrigger } from '@/ui/Popover'
import { RatioIcon } from '@/ui/RatioIcon'

import { BackgroundForm } from './BackgroundForm'
import { CanvasShapeTile } from './CanvasShapeTile'
import { SECTION_TITLE_CLASSES } from './editor-classes'

interface CanvasMenuProps {
  project: EditorProject
}

/** Shape and background of the canvas. */
export function CanvasMenu(props: CanvasMenuProps) {
  const { project } = props
  const { width, height } = project.size
  const shape = canvasShapeOf(project.size)
  const label = shape ?? `${width} x ${height}`

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Chip size="bar" data-canvas-menu aria-label={`Canvas: ${label}`}>
          <RatioIcon ratio={`${width}:${height}`} />
          {label}
        </Chip>
      </PopoverTrigger>
      <PopoverContent align="end" className="flex w-80 flex-col gap-3 p-3">
        <div className="flex flex-col gap-1.5">
          <h3 className={SECTION_TITLE_CLASSES}>Canvas</h3>
          <div role="radiogroup" aria-label="Canvas" className="grid grid-cols-4 gap-1.5">
            {CANVAS_SHAPES.map((entry) => {
              return <CanvasShapeTile key={entry} shape={entry} isActive={entry === shape} />
            })}
          </div>
        </div>
        <BackgroundForm project={project} />
      </PopoverContent>
    </Popover>
  )
}
