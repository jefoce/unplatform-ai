import { isNil } from 'lodash-es'
import { type Material, Mesh, type Object3D } from 'three'

import { DEPTH_MATERIAL } from './head-materials'

const PLAIN_KEY = 'plainMaterial'

/**
 * Swaps the materials of an item for depth colors and back. People do this
 * themselves, because a stretched head needs its own depth material.
 */
export function dressForDepth(root: Object3D, isDepth: boolean): void {
  root.traverse((node) => {
    if (!(node instanceof Mesh)) {
      return
    }

    const plain = node.userData[PLAIN_KEY] as Material | undefined

    if (isDepth && isNil(plain)) {
      node.userData[PLAIN_KEY] = node.material
      node.material = DEPTH_MATERIAL
    }

    if (!isDepth && !isNil(plain)) {
      node.material = plain
      node.userData[PLAIN_KEY] = undefined
    }
  })
}
