import { isNil } from 'lodash-es'
import { BufferGeometry, type Material, Mesh, type Object3D } from 'three'

import type { BodyBuild } from '@/core/scene/body-build'

import type { BodyShapes } from './body-shapes'

/** Where a mesh is in the shape file. */
interface ShapeRow {
  shapes: BodyShapes

  /** Number of its first point. */
  first: number
}

/** Copies of a person share their geometry, so the rows are found by it. */
const rows = new WeakMap<BufferGeometry, ShapeRow>()

function isShaped(mesh: Mesh): boolean {
  // The body has no face muscles. Eyes, teeth and lashes have some and keep their size.
  return isNil(mesh.morphTargetDictionary) || (mesh.material as Material).name === 'skin'
}

/** Has to run before the materials of the file are replaced. */
export function giveShapes(figure: Object3D, shapes: BodyShapes): void {
  let first = 0

  figure.traverse((node) => {
    if (node instanceof Mesh && isShaped(node)) {
      const geometry = node.geometry as BufferGeometry

      rows.set(geometry, { shapes, first })
      first += geometry.getAttribute('position').count
    }
  })
}

/** Its own points, but the same face muscles. Those are most of the memory and never change. */
function ownCopy(rest: BufferGeometry): BufferGeometry {
  const copy = new BufferGeometry()

  for (const [name, attribute] of Object.entries(rest.attributes)) {
    copy.setAttribute(name, attribute.clone())
  }

  copy.setIndex(rest.index?.clone() ?? null)
  copy.morphAttributes = rest.morphAttributes
  copy.morphTargetsRelative = rest.morphTargetsRelative

  return copy
}

interface ShapedPart extends ShapeRow {
  mesh: Mesh
  rest: BufferGeometry
  own: BufferGeometry | null
}

/** The skin of one person. It gets its own points only while it is not average. */
export class ShapedBody {
  readonly #parts: ShapedPart[] = []

  constructor(figure: Object3D) {
    figure.traverse((node) => {
      if (node instanceof Mesh) {
        const rest = node.geometry as BufferGeometry
        const row = rows.get(rest)

        if (row) {
          this.#parts.push({ ...row, mesh: node, rest, own: null })
        }
      }
    })
  }

  shape(build: BodyBuild | undefined): void {
    for (const part of this.#parts) {
      const { mesh, rest, first, shapes } = part

      if (isNil(build)) {
        mesh.geometry = rest
        part.own?.dispose()
        part.own = null
      } else {
        part.own ??= ownCopy(rest)
        shapes.reshape({ rest, geometry: part.own, first, build })
        mesh.geometry = part.own
      }
    }
  }
}
