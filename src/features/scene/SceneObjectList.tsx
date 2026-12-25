'use client'

import { isEmpty } from 'lodash-es'

import { objectTitle } from '@/core/scene/object-title'
import { Button } from '@/ui/Button'

import { ObjectRow } from './ObjectRow'
import { openTab } from './scene-actions'
import { useSceneStore } from './scene-store'

function handleAdd(): void {
  openTab('add')
}

/** Everything in the scene, one row each, as the layers of the mask editor. */
export function SceneObjectList() {
  const objects = useSceneStore((state) => {
    return state.document.objects
  })

  const selectedId = useSceneStore((state) => {
    return state.selectedId
  })

  const alsoIds = useSceneStore((state) => {
    return state.alsoIds
  })

  return (
    <div
      data-scene-objects
      className="flex h-40 min-h-0 shrink-0 flex-col gap-1 rounded-control border border-line bg-surface-2 p-1"
    >
      <Button variant="ghost" size="sm" className="self-start" onClick={handleAdd}>
        + Object
      </Button>
      <div className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto">
        {objects.map((object) => {
          return (
            <ObjectRow
              key={object.id}
              object={object}
              title={objectTitle(objects, object)}
              isSelected={object.id === selectedId || alsoIds.includes(object.id)}
            />
          )
        })}
        {isEmpty(objects) && (
          <p className="px-3 text-xs text-fg-2">Empty scene. Pick something from Add.</p>
        )}
      </div>
    </div>
  )
}
