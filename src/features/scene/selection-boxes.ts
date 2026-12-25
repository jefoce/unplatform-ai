import { Box3Helper, Color, Group } from 'three'

import type { SceneObjects } from './scene-objects'

const BOX_COLOR = new Color(0xb4ff5a)

/** Outlines around several selected objects. A single one already has the gizmo. */
export class SelectionBoxes {
  readonly root = new Group()
  readonly #boxes: Box3Helper[] = []

  show(objects: SceneObjects, ids: readonly string[]): void {
    this.dispose()

    for (const id of ids) {
      const bounds = objects.boundsOf(id)

      if (bounds) {
        const box = new Box3Helper(bounds.box, BOX_COLOR)
        const place = new Group()

        // Objects move while the clip plays, so the box reads their place every frame.
        place.matrixAutoUpdate = false
        place.matrix = bounds.node.matrix
        place.add(box)
        this.#boxes.push(box)
        this.root.add(place)
      }
    }
  }

  dispose(): void {
    for (const box of this.#boxes) {
      box.dispose()
    }

    this.#boxes.length = 0
    this.root.clear()
  }
}
