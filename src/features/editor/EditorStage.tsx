'use client'

import { isNil } from 'lodash-es'
import type { ReactNode } from 'react'

import type { EditorProject } from '@/core/editor/types'
import { cn } from '@/lib/cn'
import { ZoomLayer } from '@/ui/ZoomLayer'

import { useEditorStore } from './editor-store'
import { EditorHeader } from './EditorHeader'
import { MediaPlayers } from './preview/MediaPlayers'
import { usePreview } from './preview/use-preview'
import { StageSelection } from './StageSelection'

interface EditorStageProps {
  island: ReactNode
  project: EditorProject
}

/** Preview with the selection frame of the current clip on top. */
export function EditorStage(props: EditorStageProps) {
  const { project } = props
  const { canvasRef, error, setPlayer, handleChange } = usePreview(project)
  const { width, height } = project.size

  const isGliding = useEditorStore((state) => {
    return state.isGliding
  })

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-card border border-line bg-surface-2 ui-enter">
      <EditorHeader island={props.island} project={project} />
      <div className="relative min-h-0 flex-1 overflow-hidden" style={{ containerType: 'size' }}>
        <ZoomLayer resetKey={project.id} aspect={width / height}>
          <div
            className={cn('relative bg-stage', isGliding && 'ui-glide')}
            style={{
              aspectRatio: `${width} / ${height}`,
              width: `min(100cqw - 1rem, (100cqh - 0.75rem) * ${width / height})`,
            }}
          >
            <MediaPlayers project={project} onPlayer={setPlayer} onChange={handleChange} />
            <canvas ref={canvasRef} data-editor-canvas className="absolute inset-0 size-full" />
            <StageSelection project={project} />
            {!isNil(error) && (
              <p className="absolute inset-0 flex items-center justify-center p-6 text-sm text-danger">
                {error}
              </p>
            )}
          </div>
        </ZoomLayer>
      </div>
    </div>
  )
}
