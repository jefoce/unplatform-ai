import { isNil } from 'lodash-es'
import { BufferAttribute, type BufferGeometry, Vector3 } from 'three'

/** Vertices on both sides of a texture seam share this id. Written by the build script. */
const SHARED_ID = '_vid'

/** Corner of a face, moved by one shape. */
function cornerOf(params: CornerParams): Vector3 {
  const { geometry, vertex, offset } = params
  const point = new Vector3().fromBufferAttribute(geometry.getAttribute('position'), vertex)

  if (offset) {
    point.add(new Vector3().fromBufferAttribute(offset, vertex))
  }

  return point
}

interface CornerParams {
  geometry: BufferGeometry
  vertex: number
  offset: BufferAttribute | null
}

/** Area-weighted normals per shared vertex, for the resting face plus one shape. */
function sharedNormals(geometry: BufferGeometry, offset: BufferAttribute | null): Float32Array {
  const ids = geometry.getAttribute(SHARED_ID)
  const indices = geometry.index?.array ?? []
  const sums = new Float32Array(65536 * 3)

  for (let face = 0; face < indices.length; face += 3) {
    const vertices = Array.from(indices.slice(face, face + 3))

    const [a, b, c] = vertices.map((vertex) => {
      return cornerOf({ geometry, vertex, offset })
    }) as [Vector3, Vector3, Vector3]

    const normal = b.sub(a).cross(c.sub(a)).toArray()

    for (const vertex of vertices) {
      const id = ids.getX(vertex) * 3

      for (const [axis, value] of normal.entries()) {
        sums[id + axis] = (sums[id + axis] ?? 0) + value
      }
    }
  }

  return sums
}

function normalOf(sums: Float32Array, id: number): Vector3 {
  return new Vector3(sums[id * 3], sums[id * 3 + 1], sums[id * 3 + 2]).normalize()
}

/**
 * Adds normals to every face shape, so light follows a lifted cheek or a furrow.
 * The file leaves them out: they cost as much space as the shapes and take
 * a moment to compute.
 */
export function addShapeNormals(geometry: BufferGeometry): void {
  const shapes = geometry.morphAttributes.position
  const ids = geometry.getAttribute(SHARED_ID)

  if (isNil(shapes) || isNil(ids)) {
    return
  }

  const rest = sharedNormals(geometry, null)

  geometry.morphAttributes.normal = shapes.map((shape) => {
    const moved = sharedNormals(geometry, shape as BufferAttribute)
    const normals = new BufferAttribute(new Float32Array(shape.count * 3), 3)

    for (let vertex = 0; vertex < shape.count; vertex += 1) {
      const id = ids.getX(vertex)
      const turn = normalOf(moved, id).sub(normalOf(rest, id))

      normals.setXYZ(vertex, turn.x, turn.y, turn.z)
    }

    return normals
  })
}
