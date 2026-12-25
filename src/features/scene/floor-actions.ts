import { isEmpty, map } from 'lodash-es'

import { aboveFloor } from '@/core/scene/floor-contact'
import { writeLocal } from '@/lib/local-store'
import { STORAGE_KEYS } from '@/lib/storage-keys'

import { editObjects, resetSteps, selectedIds, useSceneStore } from './scene-store'

/** Keeps what the user moves above the floor. What is selected comes up right away. */
export function toggleFloor(): void {
  const isAboveFloor = !useSceneStore.getState().isAboveFloor

  useSceneStore.setState({ isAboveFloor })
  writeLocal(STORAGE_KEYS.sceneFloor, isAboveFloor)

  if (isAboveFloor) {
    resetSteps()

    const { objects } = useSceneStore.getState().document
    const ids = selectedIds()

    const sunk = objects.filter((object) => {
      return ids.includes(object.id) && aboveFloor(object) !== object
    })

    if (!isEmpty(sunk)) {
      editObjects(map(sunk, 'id'), aboveFloor)
    }
  }
}
