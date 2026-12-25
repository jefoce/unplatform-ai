import { Group, Mesh, MeshBasicMaterial, SphereGeometry, Vector3 } from 'three'

import { POSE_COLORS, POSE_LINES, POSE_POINTS } from '@/core/scene/pose-map'

import type { Character } from './character'

const POINT_RADIUS = 0.022
const LINE_RADIUS = 0.02

const BALL = new SphereGeometry(1, 16, 12)

const MATERIALS = POSE_COLORS.map((color) => {
  return new MeshBasicMaterial({ color })
})

/** Lines are a little darker than points, as in the pictures pose models learned from. */
const LINE_MATERIALS = POSE_COLORS.map((color) => {
  const material = new MeshBasicMaterial({ color })

  material.color.multiplyScalar(0.6)

  return material
})

const UP = new Vector3(0, 1, 0)

/** The colored joint figure pose-control models read. */
export class PoseFigure {
  readonly root = new Group()
  readonly #character: Character
  readonly #points: Mesh[]
  readonly #lines: Mesh[]

  constructor(character: Character) {
    this.#character = character

    this.#points = POSE_POINTS.map((_point, index) => {
      const mesh = new Mesh(BALL, MATERIALS[index])

      mesh.scale.setScalar(POINT_RADIUS)

      return mesh
    })

    this.#lines = POSE_LINES.map((_line, index) => {
      return new Mesh(BALL, LINE_MATERIALS[index])
    })

    this.root.add(...this.#lines, ...this.#points)
    this.setVisible(false)
  }

  setVisible(isVisible: boolean): void {
    this.root.visible = isVisible
  }

  update(): void {
    if (!this.root.visible) {
      return
    }

    const { rig, raised } = this.#character

    this.root.position.y = raised

    for (const [index, { joint, offset }] of POSE_POINTS.entries()) {
      const point = this.#points[index]

      if (point) {
        point.position.set(...(offset ?? [0, 0, 0]))
        point.position.applyQuaternion(rig.turned(joint)).add(rig.place(joint))
      }
    }

    for (const [index, [from, to]] of POSE_LINES.entries()) {
      const line = this.#lines[index]
      const start = this.#points[from]
      const end = this.#points[to]

      if (line && start && end) {
        const along = end.position.clone().sub(start.position)

        line.position.copy(start.position).addScaledVector(along, 0.5)
        line.scale.set(LINE_RADIUS, along.length() / 2, LINE_RADIUS)
        line.quaternion.setFromUnitVectors(UP, along.normalize())
      }
    }
  }
}
