import { BufferGeometry, Line, LineBasicMaterial, Vector3 } from 'three'

import type { Vec3 } from '@/core/scene/camera-moves'

/** The way the camera flies, as a line in the free view. */
export class ShotPath {
  readonly line = new Line(
    new BufferGeometry(),
    new LineBasicMaterial({ color: 0xb4ff5a, transparent: true, opacity: 0.8 }),
  )

  show(points: readonly Vec3[]): void {
    this.line.geometry.dispose()

    this.line.geometry = new BufferGeometry().setFromPoints(
      points.map((point) => {
        return new Vector3(...point)
      }),
    )
  }

  dispose(): void {
    this.line.geometry.dispose()
    this.line.material.dispose()
  }
}
