'use client'

import { isNil } from 'lodash-es'
import type { RefObject } from 'react'

import { CLIP_SIZES } from '@/core/scene/clip'
import { Spinner } from '@/ui/Spinner'

import { CameraInset } from './CameraInset'
import { useSceneStore } from './scene-store'
import { StageProblem } from './StageProblem'

interface SceneStageViewProps {
  canvasRef: RefObject<HTMLCanvasElement | null>
  isReady: boolean
  error: string | null
  attempt: number
  onReload: () => void
}

/** The picture, as large as fits, in the shape of the clip. */
export function SceneStageView(props: SceneStageViewProps) {
  const { canvasRef, isReady, error, attempt } = props

  const aspect = useSceneStore((state) => {
    return state.document.format.aspect
  })

  const isFree = useSceneStore((state) => {
    return state.view === 'free'
  })

  const { width, height } = CLIP_SIZES[aspect]
  const ratio = width / height

  return (
    <div className="flex min-h-0 flex-1 max-compact:h-[46vh] max-compact:flex-none">
      <div className="flex min-h-0 flex-1 items-center justify-center rounded-card bg-surface-2 p-3">
        <div
          className="flex size-full items-center justify-center"
          style={{ containerType: 'size' }}
        >
          <div
            data-scene-stage
            className="relative overflow-hidden rounded-control bg-surface-2"
            style={{ width: `min(100cqw, ${String(ratio * 100)}cqh)`, aspectRatio: ratio }}
          >
            <canvas
              key={attempt}
              ref={canvasRef}
              aria-label="Scene"
              className="absolute inset-0 size-full touch-none"
            />
            {isReady && isFree && <CameraInset />}
            {!isReady && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-fg-2">
                {isNil(error) && <Spinner size={24} />}
                {!isNil(error) && (
                  <StageProblem text={`3D cannot be shown. ${error}`} onReload={props.onReload} />
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
