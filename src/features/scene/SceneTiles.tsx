'use client'

import { isEmpty } from 'lodash-es'

import { SCENE_TEMPLATES } from '@/core/scene/scene-templates'
import type { SceneRecord } from '@/core/schemas/scene-record'
import { useSceneBuilderStore } from '@/features/shared/scene-builder-store'
import { uploadThumbUrl } from '@/lib/api/media-urls'

import { PanelSection } from './PanelSection'
import { loadTemplate } from './scene-actions'
import { switchSession } from './scene-session'
import { useSceneStore } from './scene-store'
import { SceneTile } from './SceneTile'
import { useScenes } from './use-scenes'

const TILE_WIDTH = 240

function openRecord(scene: SceneRecord): void {
  const purpose = useSceneBuilderStore.getState().request?.purpose ?? 'library'

  void switchSession({ purpose, source: { kind: 'record', scene } })
}

/** Scenes from the 3D history to open here, then starter scenes that replace the objects. */
export function SceneTiles() {
  const { scenes } = useScenes()

  const openId = useSceneStore((state) => {
    return state.sceneId
  })

  return (
    <>
      {!isEmpty(scenes) && (
        <PanelSection title="Your 3D scenes">
          {scenes.map((scene) => {
            const uploadId = scene.renders[0]?.uploadId ?? ''

            const handleOpen = () => {
              openRecord(scene)
            }

            return (
              <SceneTile
                key={scene.id}
                title={scene.title}
                pictureId={`record:${scene.id}`}
                source={null}
                url={uploadThumbUrl(uploadId, TILE_WIDTH)}
                isActive={scene.id === openId}
                onPick={handleOpen}
              />
            )
          })}
        </PanelSection>
      )}
      <PanelSection title="Starter scenes">
        {SCENE_TEMPLATES.map((template) => {
          const { id, title, objects, framing } = template

          const handleOpen = () => {
            loadTemplate(template)
          }

          return (
            <SceneTile
              key={id}
              title={title}
              pictureId={`scene:${id}`}
              source={{ kind: 'scene', objects, framing }}
              onPick={handleOpen}
            />
          )
        })}
      </PanelSection>
    </>
  )
}
