import { isEmpty, isNil } from 'lodash-es'
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Euler,
  ExtrudeGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  Shape as OutlineShape,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

import type { Vec3 } from '@/core/scene/camera-moves'
import { OBJECT_COLORS, type ObjectColor } from '@/core/scene/scene-object'
import {
  type ItemPart,
  jointAngle,
  type LibraryItem,
  type MovedSoFar,
  type PartJoint,
  type Shape,
} from '@/core/scene/shapes'

const DEG = Math.PI / 180

export function eulerOf(turnDeg: Vec3): Euler {
  return new Euler(turnDeg[0] * DEG, turnDeg[1] * DEG, turnDeg[2] * DEG)
}

/** Ramp: high at the back, down to the front. */
function wedgeGeometry(): BufferGeometry {
  const outline = new OutlineShape()

  outline.moveTo(-0.5, -0.5)
  outline.lineTo(0.5, -0.5)
  outline.lineTo(0.5, 0.5)
  outline.closePath()

  const geometry = new ExtrudeGeometry(outline, { depth: 1, bevelEnabled: false })

  return geometry.translate(0, 0, -0.5).rotateY(Math.PI / 2)
}

const UNIT_SHAPES: Record<Exclude<Shape, 'capsule'>, () => BufferGeometry> = {
  box: () => {
    return new BoxGeometry(1, 1, 1)
  },
  sphere: () => {
    return new SphereGeometry(0.5, 24, 16)
  },
  cylinder: () => {
    return new CylinderGeometry(0.5, 0.5, 1, 24)
  },
  cone: () => {
    return new ConeGeometry(0.5, 1, 24)
  },
  pyramid: () => {
    return new ConeGeometry(Math.SQRT1_2, 1, 4).rotateY(Math.PI / 4)
  },
  wedge: wedgeGeometry,
  torus: () => {
    return new TorusGeometry(0.375, 0.125, 12, 32)
  },
}

/** Geometry at its real size. Capsules keep round ends at any length. */
function sizedGeometry(part: ItemPart): BufferGeometry {
  const { shape, size } = part
  const [width, height, depth] = size

  if (shape === 'capsule') {
    const straight = Math.max(0.001, height - width)

    return new CapsuleGeometry(width / 2, straight, 6, 14).scale(1, 1, depth / width)
  }

  return UNIT_SHAPES[shape]().scale(width, height, depth)
}

/** Merging needs every part in the same layout. */
function unindexed(geometry: BufferGeometry): BufferGeometry {
  if (geometry.index) {
    return geometry.toNonIndexed()
  }

  return geometry
}

/** One part placed inside its item, with the shade baked in as vertex color. */
function partGeometry(part: ItemPart): BufferGeometry {
  const { at, turnDeg = [0, 0, 0], shade = 1 } = part
  const sized = sizedGeometry(part)
  const geometry = unindexed(sized)

  geometry.deleteAttribute('uv')

  geometry.applyMatrix4(
    new Matrix4().compose(
      new Vector3(...at),
      new Quaternion().setFromEuler(eulerOf(turnDeg)),
      new Vector3(1, 1, 1),
    ),
  )

  const count = geometry.getAttribute('position').count

  geometry.setAttribute('color', new BufferAttribute(new Float32Array(count * 3).fill(shade), 3))

  return geometry
}

interface MovingPart {
  part: ItemPart
  geometry: BufferGeometry
}

interface ItemGeometry {
  still: BufferGeometry | null
  moving: MovingPart[]
}

function itemGeometry(item: LibraryItem): ItemGeometry {
  const still: BufferGeometry[] = []
  const moving: MovingPart[] = []

  for (const part of item.parts) {
    const geometry = partGeometry(part)

    if (isNil(part.joint)) {
      still.push(geometry)

      continue
    }

    const [x, y, z] = part.joint.pivot

    moving.push({ part, geometry: geometry.translate(-x, -y, -z) })
  }

  if (isEmpty(still)) {
    return { still: null, moving }
  }

  return { still: mergeGeometries(still), moving }
}

/** Builds library items and shares geometry and materials between copies. */
export class ItemFactory {
  readonly #geometry = new Map<string, ItemGeometry>()
  readonly #materials = new Map<ObjectColor, MeshStandardMaterial>()

  /** All still parts are one mesh, so a house costs one draw call. */
  build(item: LibraryItem, color: ObjectColor): Group {
    const group = new Group()
    const geometry = this.#geometry.get(item.id) ?? itemGeometry(item)
    const material = this.#material(color)

    this.#geometry.set(item.id, geometry)

    if (geometry.still) {
      group.add(new Mesh(geometry.still, material))
    }

    for (const { part, geometry: partShape } of geometry.moving) {
      const mesh = new Mesh(partShape, material)

      mesh.position.set(...(part.joint?.pivot ?? [0, 0, 0]))
      mesh.userData.joint = part.joint
      group.add(mesh)
    }

    group.traverse((node) => {
      node.castShadow = true
      node.receiveShadow = true
    })

    return group
  }

  #material(color: ObjectColor): MeshStandardMaterial {
    const known = this.#materials.get(color)

    if (known) {
      return known
    }

    const material = new MeshStandardMaterial({
      color: OBJECT_COLORS[color],
      roughness: 1,
      vertexColors: true,
    })

    this.#materials.set(color, material)

    return material
  }

  dispose(): void {
    for (const { still, moving } of this.#geometry.values()) {
      still?.dispose()

      for (const { geometry } of moving) {
        geometry.dispose()
      }
    }

    for (const material of this.#materials.values()) {
      material.dispose()
    }
  }
}

/** Turns legs, wheels and wings for this moment. */
export function moveJoints(group: Group, moved: MovedSoFar): void {
  for (const child of group.children) {
    const joint = child.userData.joint as PartJoint | undefined

    if (!isNil(joint)) {
      child.rotation[joint.axis] = jointAngle(joint, moved) * DEG
    }
  }
}
