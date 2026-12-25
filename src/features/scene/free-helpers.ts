import { type CameraHelper, GridHelper, Group, type PerspectiveCamera } from 'three'

import type { Vec3 } from '@/core/scene/camera-moves'

import { ShotPath } from './shot-path'
import { shotHelper } from './stage-helpers'

/** Shown only while flying around: floor grid, the clip camera and its path. */
export class FreeHelpers {
  readonly root = new Group()
  readonly #camera: CameraHelper
  readonly #path = new ShotPath()
  readonly #grid = new GridHelper(40, 40, 0x555555, 0x777777)

  constructor(shotCamera: PerspectiveCamera) {
    this.#camera = shotHelper(shotCamera)
    this.root.add(this.#grid, this.#camera, this.#path.line)
  }

  showPath(points: readonly Vec3[]): void {
    this.#path.show(points)
  }

  update(isVisible: boolean): void {
    this.#camera.update()
    this.root.visible = isVisible
  }

  dispose(): void {
    this.#camera.dispose()
    this.#path.dispose()
    this.#grid.dispose()
  }
}
