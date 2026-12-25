'use client'

import { isNil } from 'lodash-es'

import type { Vec3 } from '@/core/scene/camera-moves'
import { lowestPoint } from '@/core/scene/floor-contact'
import { clipMoment, keyedTransform } from '@/core/scene/object-motion'
import { objectTitle } from '@/core/scene/object-title'
import type { ObjectColor, ObjectTransform } from '@/core/scene/scene-object'
import { Button } from '@/ui/Button'

import { BuildFields } from './BuildFields'
import { ColorSwatches } from './ColorSwatches'
import { MovementFields } from './MovementFields'
import { NeedsObject } from './NeedsObject'
import { ObjectNameField } from './ObjectNameField'
import { PanelSection } from './PanelSection'
import { openTab } from './scene-actions'
import {
  editObjects,
  selectedIds,
  useIsStill,
  useSceneStore,
  useSelectedObject,
} from './scene-store'
import { transformSelected } from './selection-actions'
import { VectorField } from './VectorField'

function handleOpenAdd(): void {
  openTab('add')
}

function handleColor(color: ObjectColor): void {
  editObjects(selectedIds(), (object) => {
    return { ...object, color }
  })
}

/** Everything about the selected object. Numbers show the moment of the playhead. */
export function EditPanel() {
  const object = useSelectedObject()
  const isStill = useIsStill()

  const at = useSceneStore((state) => {
    return state.at
  })

  const seconds = useSceneStore((state) => {
    return state.document.format.seconds
  })

  const objects = useSceneStore((state) => {
    return state.document.objects
  })

  const others = useSceneStore((state) => {
    return state.alsoIds.length
  })

  if (isNil(object)) {
    return (
      <NeedsObject
        text="Click an object in the picture or in the list to change it."
        action="Add an object"
        onAct={handleOpenAdd}
      />
    )
  }

  const transform = keyedTransform(object, clipMoment(at, seconds))
  const isSingle = others === 0
  const height = lowestPoint(object, transform)
  const isOffFloor = Math.abs(height) > 0.005
  const ownTitle = objectTitle(objects, object)
  const title = isSingle ? ownTitle : `${String(others + 1)} objects`

  const handleFloor = () => {
    const [x, y, z] = transform.position

    handleTransform({ position: [x, y - height, z] })
  }

  const handleTransform = (change: Partial<ObjectTransform>) => {
    transformSelected({ ...transform, ...change })
  }

  const handlePosition = (position: Vec3) => {
    handleTransform({ position })
  }

  const handleTurn = (turnDeg: Vec3) => {
    handleTransform({ turnDeg })
  }

  const handleScale = (scale: Vec3) => {
    handleTransform({ scale })
  }

  return (
    <>
      <PanelSection
        title={title}
        layout="rows"
        action={
          isOffFloor && (
            <Button size="sm" variant="ghost" onClick={handleFloor}>
              Put on floor
            </Button>
          )
        }
      >
        <div className="space-y-2">
          {isSingle && <ObjectNameField object={object} title={ownTitle} />}
          <VectorField label="Position" value={transform.position} onChange={handlePosition} />
          <VectorField label="Turn" step={5} value={transform.turnDeg} onChange={handleTurn} />
          <VectorField label="Size" min={0.01} value={transform.scale} onChange={handleScale} />
        </div>
      </PanelSection>
      {isSingle && <BuildFields body={object.body} />}
      {(isNil(object.body) || !isSingle) && (
        <PanelSection title="Color" layout="rows">
          <ColorSwatches value={object.color} onChange={handleColor} />
        </PanelSection>
      )}
      {!isStill && isSingle && <MovementFields object={object} />}
    </>
  )
}
