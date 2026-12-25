import { isString } from 'lodash-es'
import { CameraHelper, Color, type Object3D, type PerspectiveCamera } from 'three'

const SHOT_COLOR = new Color(0x6e6e6e)

/** Quiet outline of what the clip camera sees. */
export function shotHelper(camera: PerspectiveCamera): CameraHelper {
  const helper = new CameraHelper(camera)

  helper.setColors(SHOT_COLOR, SHOT_COLOR, SHOT_COLOR, SHOT_COLOR, SHOT_COLOR)

  return helper
}

/** Id of the scene object a node belongs to. */
export function objectIdOf(node: Object3D | null): string | null {
  let current = node

  while (current) {
    const id: unknown = current.userData.objectId

    if (isString(id)) {
      return id
    }

    current = current.parent
  }

  return null
}
