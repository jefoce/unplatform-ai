'use client'

import { useRef } from 'react'
import { isNil } from 'lodash-es'

import type { SceneShot } from '@/core/scene/scene-settings'
import type { ScenePurpose } from '@/features/shared/scene-builder-store'
import { cn } from '@/lib/cn'

import { EditorContext } from './editor-context'
import { useIsStill, useSceneStore } from './scene-store'
import { SceneFooter } from './SceneFooter'
import { SceneObjectList } from './SceneObjectList'
import { ScenePanel } from './ScenePanel'
import { SceneStageView } from './SceneStageView'
import { SceneTimeline } from './SceneTimeline'
import { SceneToolbar } from './SceneToolbar'
import { useDragSteps } from './use-drag-steps'
import { useSceneKeys } from './use-scene-keys'
import { useSceneRender } from './use-scene-render'
import { useSceneStage } from './use-scene-stage'
import { useSceneVoices } from './use-scene-voices'

interface SceneBuilderProps {
  purpose: ScenePurpose
  onClose: () => void
  onCancel: () => void
}

/** The moment under the playhead. */
function stillShot(): SceneShot {
  return { kind: 'still', at: useSceneStore.getState().at }
}

/** The whole clip, or the one shot of a still scene. */
function mainShot(): SceneShot {
  if (useSceneStore.getState().document.format.mode === 'still') {
    return stillShot()
  }

  return { kind: 'clip' }
}

/** Same frame as the mask editor: picture and tools left, library and objects right. */
export function SceneBuilder(props: SceneBuilderProps) {
  const { purpose } = props
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { isRendering, done, save } = useSceneRender(purpose, props.onClose)
  const { tools, error, attempt, reload } = useSceneStage(canvasRef, isRendering)
  const isReady = !isNil(tools)
  const isStill = useIsStill()

  useSceneKeys(isReady && !isRendering)
  useDragSteps()
  useSceneVoices(isReady && !isRendering)

  const saveAs = (shot: SceneShot, isCopy: boolean): void => {
    if (tools) {
      useSceneStore.setState({ isPlaying: false })
      void save({ stage: tools.stage, shot, isCopy })
    }
  }

  const handleFrame = () => {
    saveAs(stillShot(), false)
  }

  const handleMain = () => {
    saveAs(mainShot(), false)
  }

  const handleCopy = () => {
    saveAs(mainShot(), true)
  }

  return (
    <EditorContext.Provider value={tools?.editor ?? null}>
      <div data-scene-builder className="flex size-full min-h-0 flex-col gap-2">
        <div
          inert={isRendering}
          className={cn(
            'flex min-h-0 flex-1 gap-2 max-compact:flex-col max-compact:overflow-y-auto',
            isRendering && 'opacity-60',
          )}
        >
          <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2 max-compact:flex-none">
            <SceneStageView
              canvasRef={canvasRef}
              isReady={isReady}
              error={error}
              attempt={attempt}
              onReload={reload}
            />
            {!isStill && <SceneTimeline />}
            <SceneToolbar />
          </div>
          <div className="flex min-h-0 w-90 shrink-0 flex-col gap-2 max-compact:w-full">
            <ScenePanel />
            <SceneObjectList />
          </div>
        </div>
        <SceneFooter
          isReady={isReady}
          isRendering={isRendering}
          done={done}
          purpose={purpose}
          onCancel={props.onCancel}
          onFrame={handleFrame}
          onMain={handleMain}
          onCopy={handleCopy}
        />
      </div>
    </EditorContext.Provider>
  )
}
