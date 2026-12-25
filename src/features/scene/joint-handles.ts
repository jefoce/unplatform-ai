import { isNil } from 'lodash-es'
import {
  BufferGeometry,
  Float32BufferAttribute,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  SphereGeometry,
  Vector3,
} from 'three'

import type { PoseJoint } from '@/core/scene/body-pose'

import type { Character } from './character'

/** A dot on a bone, and the joint its rings turn. Finger and toe tips turn their hand or foot. */
interface JointHandle {
  bone: string
  joint: PoseJoint
}

const TRUNK: JointHandle[] = (['pelvis', 'spine_01', 'spine_03', 'neck_01', 'head'] as const).map(
  (joint) => {
    return { bone: joint, joint }
  },
)

const LIMB_BONES = ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot'] as const

const HANDLES: readonly JointHandle[] = [
  ...TRUNK,
  ...(['l', 'r'] as const).flatMap((side): JointHandle[] => {
    return [
      ...LIMB_BONES.map((bone) => {
        return { bone: `${bone}_${side}`, joint: `${bone}_${side}` as const }
      }),
      { bone: `middle_01_${side}`, joint: `hand_${side}` },
      { bone: `ball_${side}`, joint: `foot_${side}` },
    ]
  }),
]

/** Bones drawn as thin lines, so the dots read as one body. */
const LINKS: readonly string[] = [
  ...['pelvis', 'spine_01', 'spine_01', 'spine_03', 'spine_03', 'neck_01', 'neck_01', 'head'],
  ...(['l', 'r'] as const).flatMap((side) => {
    const armLine = ['spine_03', 'upperarm', 'lowerarm', 'hand', 'middle_01']
    const legLine = ['pelvis', 'thigh', 'calf', 'foot', 'ball']

    return [armLine, legLine].flatMap((line) => {
      return line.slice(1).flatMap((bone, index) => {
        const from = line[index] ?? ''
        const isTrunk = from === 'spine_03' || from === 'pelvis'

        const start = isTrunk ? from : `${from}_${side}`

        return [start, `${bone}_${side}`]
      })
    })
  }),
]

type JointDot = Mesh<SphereGeometry, MeshBasicMaterial>

const DOT_SIZE = 0.02

/** Fingertips and toes. */
const TIP_SIZE = 0.014
const HIT_PIXELS = 16
const OVERLAY = { depthTest: false, depthWrite: false, transparent: true } as const

/** Dots on the joints of one mannequin, always in front of the body and always the same size. */
export class JointHandles {
  readonly root = new Group()
  readonly #dots: JointDot[]
  readonly #ball = new SphereGeometry(1, 16, 12)
  readonly #plain = new MeshBasicMaterial({ color: 0xffffff, opacity: 0.92, ...OVERLAY })
  readonly #active = new MeshBasicMaterial({ color: 0xb4ff5a, ...OVERLAY })
  readonly #lines = new LineSegments(
    new BufferGeometry(),
    new LineBasicMaterial({ color: 0xffffff, opacity: 0.45, ...OVERLAY }),
  )

  #character: Character | null = null
  #hovered: string | null = null
  #joint: PoseJoint | null = null

  constructor() {
    this.#dots = HANDLES.map(() => {
      const dot = new Mesh(this.#ball, this.#plain)

      dot.renderOrder = 1000

      return dot
    })

    this.#lines.renderOrder = 999
    this.#lines.frustumCulled = false
    this.root.add(this.#lines, ...this.#dots)
    this.root.visible = false
  }

  show(character: Character | null, joint: PoseJoint | null): void {
    this.#character = character
    this.#joint = joint
    this.root.visible = !isNil(character)
  }

  setHovered(bone: string | null): void {
    this.#hovered = bone
  }

  /** World place of a bone of the shown mannequin. */
  worldPlace(bone: string): Vector3 {
    const character = this.#character

    if (!character) {
      return new Vector3()
    }

    const place = character.rig.place(bone).clone()

    place.y += character.raised

    return character.root.localToWorld(place)
  }

  update(camera: PerspectiveCamera): void {
    const character = this.#character

    if (!character) {
      return
    }

    character.root.updateMatrixWorld()

    const zoom = Math.tan((camera.fov * Math.PI) / 360)

    for (const [index, handle] of HANDLES.entries()) {
      const dot = this.#dots[index]

      if (dot) {
        dot.position.copy(this.worldPlace(handle.bone))
        this.#paintDot(dot, handle)
        dot.scale.multiplyScalar(dot.position.distanceTo(camera.position) * zoom)
      }
    }

    this.#lines.geometry.setAttribute(
      'position',
      new Float32BufferAttribute(
        LINKS.flatMap((bone) => {
          return this.worldPlace(bone).toArray()
        }),
        3,
      ),
    )
  }

  /** Size before the distance to the camera, and color. */
  #paintDot(dot: JointDot, handle: JointHandle): void {
    const { bone, joint } = handle
    const isTip = bone !== joint
    const isActive = !isTip && joint === this.#joint
    const size = isTip ? TIP_SIZE : DOT_SIZE
    const isBig = isActive || bone === this.#hovered
    const grow = isBig ? 1.5 : 1

    const material = isActive ? this.#active : this.#plain

    dot.material = material
    dot.scale.setScalar(size * grow)
  }

  /** The dot closest to a point of the picture, within reach of a finger. */
  hit(params: HitParams): JointHandle | null {
    const { camera, x, y, width, height } = params
    let best: JointHandle | null = null
    let closest = HIT_PIXELS

    if (!this.root.visible) {
      return null
    }

    for (const handle of HANDLES) {
      const place = this.worldPlace(handle.bone).project(camera)

      const distance = Math.hypot(((place.x + 1) / 2) * width - x, ((1 - place.y) / 2) * height - y)

      if (distance < closest) {
        closest = distance
        best = handle
      }
    }

    return best
  }

  dispose(): void {
    this.#ball.dispose()
    this.#plain.dispose()
    this.#active.dispose()
    this.#lines.geometry.dispose()
    this.#lines.material.dispose()
  }
}

/** A point inside the canvas and the size of the canvas, in screen pixels. */
interface HitParams {
  camera: PerspectiveCamera
  x: number
  y: number
  width: number
  height: number
}
