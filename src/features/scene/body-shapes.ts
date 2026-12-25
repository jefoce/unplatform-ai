import { type BufferAttribute, type BufferGeometry, FileLoader } from 'three'

import { type BodyBuild, buildShares } from '@/core/scene/body-build'
import { BUILD_PARTS } from '@/core/scene/build-parts'

const SHAPES = 4
const AXES = 3
const POINT_BYTES = SHAPES * AXES * 2 + BUILD_PARTS.length

/** The file counts in hundredths of a millimeter and in 255ths of a part. */
const UNIT = 0.000_01
const FULL_SHARE = 255

interface ReshapeParams {
  rest: BufferGeometry

  /** Copy of `rest` that gets the new places. */
  geometry: BufferGeometry

  /** Number of its first point in the file. */
  first: number
  build: BodyBuild
}

/** Normals of the plain mesh, worked out the same way as those of a changed one. */
const plainNormals = new WeakMap<BufferGeometry, Float32Array>()

function plainNormalsOf(rest: BufferGeometry): Float32Array {
  const known = plainNormals.get(rest)

  if (known) {
    return known
  }

  const plain = rest.clone()

  plain.computeVertexNormals()

  const normals = plain.getAttribute('normal').array as Float32Array

  plainNormals.set(rest, normals)

  return normals
}

/** How fat and muscle move every point of the body. Made by `scripts/scene/build-body-shapes.py`. */
export class BodyShapes {
  readonly #moves: Int16Array
  readonly #shares: Uint8Array

  constructor(file: ArrayBuffer) {
    const points = file.byteLength / POINT_BYTES

    this.#moves = new Int16Array(file, 0, points * SHAPES * AXES)
    this.#shares = new Uint8Array(file, this.#moves.byteLength)
  }

  static async load(url: string): Promise<BodyShapes> {
    const file = await new FileLoader().setResponseType('arraybuffer').loadAsync(url)

    return new BodyShapes(file as ArrayBuffer)
  }

  /** How much of each shape a point gets, from all parts it belongs to. */
  #weightsOf(point: number, build: BodyBuild): number[] {
    const shares = buildShares(build)
    const weights = [0, 0, 0, 0]

    for (const [index, part] of BUILD_PARTS.entries()) {
      const share = (this.#shares[point * BUILD_PARTS.length + index] ?? 0) / FULL_SHARE

      if (share > 0) {
        for (const [shape, amount] of shares[part].entries()) {
          weights[shape] = (weights[shape] ?? 0) + amount * share
        }
      }
    }

    return weights
  }

  /** Moves every point of one mesh to where this build has it. */
  reshape(params: ReshapeParams): void {
    const { rest, geometry, first, build } = params
    const places = rest.getAttribute('position')
    const moved = geometry.getAttribute('position') as BufferAttribute

    for (let index = 0; index < places.count; index += 1) {
      const point = first + index
      const weights = this.#weightsOf(point, build)

      for (let axis = 0; axis < AXES; axis += 1) {
        let move = 0

        for (const [shape, weight] of weights.entries()) {
          move += weight * (this.#moves[(point * SHAPES + shape) * AXES + axis] ?? 0)
        }

        moved.setComponent(index, axis, places.getComponent(index, axis) + move * UNIT)
      }
    }

    moved.needsUpdate = true
    this.#light(geometry, rest)
  }

  /** The surface turns with the shape. Only the change is added, so seams between meshes stay smooth. */
  #light(geometry: BufferGeometry, rest: BufferGeometry): void {
    const before = plainNormalsOf(rest)
    const drawn = rest.getAttribute('normal')

    geometry.computeVertexNormals()

    const after = geometry.getAttribute('normal') as BufferAttribute

    for (let index = 0; index < after.count; index += 1) {
      const x = drawn.getX(index) + after.getX(index) - (before[index * AXES] ?? 0)
      const y = drawn.getY(index) + after.getY(index) - (before[index * AXES + 1] ?? 0)
      const z = drawn.getZ(index) + after.getZ(index) - (before[index * AXES + 2] ?? 0)
      const length = Math.max(0.0001, Math.hypot(x, y, z))

      after.setXYZ(index, x / length, y / length, z / length)
    }

    after.needsUpdate = true
  }
}
