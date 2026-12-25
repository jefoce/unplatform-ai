'use client'

import type { ReactNode } from 'react'

import type { EditorProject } from '@/core/editor/types'
import { cn } from '@/lib/cn'

import { CanvasMenu } from './CanvasMenu'
import { EDITOR_BAR_CLASSES } from './editor-classes'
import { ExportMenu } from './ExportMenu'
import { ProjectMenu } from './ProjectMenu'

interface EditorHeaderProps {
  project: EditorProject

  /** Jobs button of the app, next to Export. */
  jobs: ReactNode
}

/** First row of the player card: room for the tabs of the app, then project, canvas and export. */
export function EditorHeader(props: EditorHeaderProps) {
  const { project } = props

  return (
    <div
      data-editor-header
      className={cn(
        EDITOR_BAR_CLASSES,
        'grid-cols-[minmax(max-content,1fr)_minmax(0,auto)_minmax(max-content,1fr)] gap-2',
      )}
    >
      <div className="w-57" />
      <ProjectMenu project={project} />
      <div className="flex items-center justify-end gap-2">
        <CanvasMenu project={project} />
        {props.jobs}
        <ExportMenu project={project} />
      </div>
    </div>
  )
}
