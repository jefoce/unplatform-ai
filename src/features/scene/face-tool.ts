import { isNil } from 'lodash-es'
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  type PerspectiveCamera,
  Plane,
  Quaternion,
  Raycaster,
  SphereGeometry,
  Vector3,
} from 'three'

import type { BodyPose } from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'
import {
  dragFace,
  dragHead,
  FACE_HANDLES,
  type FaceHandle,
  HEAD_HANDLE,
} from '@/core/scene/face-handles'
import { dragPull, PULL_HANDLES, type PullHandle } from '@/core/scene/face-pulls'
import type { FaceWeights } from '@/core/scene/scene-preset'

import type { Character } from './character'
import { pointerIn } from './pose-pointer'

/** The person whose face is open, with the face and pose of the current moment. */
export interface FacingTarget {
  character: Character
  weights: FaceWeights
  pose: BodyPose
  isMirrored: boolean

  /** Dots pull the skin instead of moving muscles. */
  isPulling: boolean
}

interface FaceToolParams {
  canvas: HTMLCanvasElement
  camera: PerspectiveCamera
  onFace: (weights: FaceWeights) => void
  onPose: (pose: BodyPose) => void
}

interface FaceDrag {
  handle: FaceHandle
  start: FacingTarget
  plane: Plane
  from: Vector3

  /** The person's left and up at the start, so a turning head stays under the pointer. */
  left: Vector3
  up: Vector3
  front: Vector3
}

function handlesOf(target: FacingTarget | null): readonly FaceHandle[] {
  if (target?.isPulling === true) {
    return PULL_HANDLES
  }

  return MUSCLE_HANDLES
}

type FaceDot = Mesh<SphereGeometry, MeshBasicMaterial>

const MUSCLE_HANDLES: readonly FaceHandle[] = [...FACE_HANDLES, HEAD_HANDLE]
const MOST_DOTS = Math.max(MUSCLE_HANDLES.length, PULL_HANDLES.length)

function isPull(handle: FaceHandle): handle is PullHandle {
  return 'place' in handle
}

const DOT_SIZE = 0.011
const HEAD_DOT_SIZE = 0.02
const HIT_PIXELS = 14
const OVERLAY = { depthTest: false, depthWrite: false, transparent: true } as const

/** Dots on the face. Drag a mouth corner, a lid or a brow and the muscle behind it follows. */
export class FaceTool {
  readonly root = new Group()
  readonly #params: FaceToolParams
  readonly #ball = new SphereGeometry(1, 14, 10)
  readonly #plain = new MeshBasicMaterial({ color: 0xffffff, opacity: 0.85, ...OVERLAY })
  readonly #active = new MeshBasicMaterial({ color: 0xb4ff5a, ...OVERLAY })
  readonly #dots: FaceDot[]
  #handles = MUSCLE_HANDLES
  #target: FacingTarget | null = null
  #hovered: FaceHandle | null = null
  #drag: FaceDrag | null = null

  constructor(params: FaceToolParams) {
    this.#params = params

    this.#dots = Array.from({ length: MOST_DOTS }, () => {
      const dot = new Mesh(this.#ball, this.#plain)

      dot.renderOrder = 1000

      return dot
    })

    this.root.add(...this.#dots)
    this.root.visible = false
  }

  get isOpen(): boolean {
    return !isNil(this.#target)
  }

  setTarget(target: FacingTarget | null): void {
    // Leaving the face must not leave its cursor and hint behind.
    if (this.#target && !target) {
      this.#drag = null
      this.#hover(null)
    }

    this.#target = target
    this.#handles = handlesOf(target)
    this.root.visible = !isNil(target)
  }

  update(camera: PerspectiveCamera): void {
    const character = this.#target?.character

    if (!character) {
      return
    }

    const zoom = Math.tan((camera.fov * Math.PI) / 360)

    character.root.updateMatrixWorld()

    for (const [index, dot] of this.#dots.entries()) {
      const handle = this.#handles[index]

      dot.visible = !isNil(handle)

      if (handle) {
        dot.position.copy(character.facePlace(handle.vertex))
        dot.visible = this.#isFacing(dot.position)
        this.#paintDot(dot, handle)
        dot.scale.multiplyScalar(zoom * dot.position.distanceTo(camera.position))
      }
    }
  }

  /** Size before the distance to the camera, and color. */
  #paintDot(dot: FaceDot, handle: FaceHandle): void {
    const isLit = handle === (this.#drag?.handle ?? this.#hovered)
    const size = handle === HEAD_HANDLE ? HEAD_DOT_SIZE : DOT_SIZE
    const grow = isLit ? 1.5 : 1
    const material = isLit ? this.#active : this.#plain

    dot.material = material
    dot.scale.setScalar(size * grow)
  }

  /** False for dots on the far half of a turned head. */
  #isFacing(place: Vector3): boolean {
    const target = this.#target

    if (!target) {
      return false
    }

    const [front] = this.#axes(target.character)

    // Middle of the skull, behind the forehead.
    const center = target.character.facePlace(HEAD_HANDLE.vertex).addScaledVector(front, -0.1)

    const outwards = place.clone().sub(center)

    outwards.y *= 0.3

    return outwards.dot(this.#params.camera.position.clone().sub(center)) > 0
  }

  /** The person's front, left and up in the world. */
  #axes(character: Character): [front: Vector3, left: Vector3, up: Vector3] {
    const turn = character.root
      .getWorldQuaternion(new Quaternion())
      .multiply(character.rig.turned('head'))

    return [
      new Vector3(0, 0, 1).applyQuaternion(turn),
      new Vector3(1, 0, 0).applyQuaternion(turn),
      new Vector3(0, 1, 0).applyQuaternion(turn),
    ]
  }

  #hit(event: PointerEvent): FaceHandle | null {
    const { x, y, width, height } = pointerIn(this.#params.canvas, event)
    let best: FaceHandle | null = null
    let closest = HIT_PIXELS

    for (const [index, handle] of this.#handles.entries()) {
      const dot = this.#dots[index]

      if (dot?.visible === true) {
        const place = dot.position.clone().project(this.#params.camera)
        const across = ((place.x + 1) / 2) * width - x
        const down = ((1 - place.y) / 2) * height - y
        const distance = Math.hypot(across, down)

        if (distance < closest) {
          closest = distance
          best = handle
        }
      }
    }

    return best
  }

  #hover(handle: FaceHandle | null): void {
    const { canvas } = this.#params
    const cursor = handle ? 'grab' : ''

    this.#hovered = handle
    canvas.style.cursor = cursor
    canvas.title = handle?.title ?? ''
  }

  /** Takes the press when it lands on a dot. */
  press(event: PointerEvent): boolean {
    const { canvas, camera } = this.#params
    const target = this.#target
    const handle = target && this.#hit(event)

    if (!target || !handle) {
      return false
    }

    const place = target.character.facePlace(handle.vertex)
    const facing = camera.getWorldDirection(new Vector3())
    const plane = new Plane().setFromNormalAndCoplanarPoint(facing, place)
    const [front, left, up] = this.#axes(target.character)

    this.#drag = {
      handle,
      start: target,
      plane,
      left,
      up,
      front,
      from: this.#pointOn(plane, event),
    }

    canvas.setPointerCapture(event.pointerId)
    canvas.style.cursor = 'grabbing'

    return true
  }

  move(event: PointerEvent): void {
    const drag = this.#drag

    if (!drag) {
      this.#hover(this.#hit(event))

      return
    }

    const { handle, start, plane, from, left, up, front } = drag
    const way = this.#pointOn(plane, event).sub(from)
    const size = start.character.root.scale.y
    const side = way.dot(left) / size
    const height = way.dot(up) / size

    if (handle === HEAD_HANDLE) {
      this.#params.onPose(dragHead({ pose: start.pose, side, height }))

      return
    }

    const { weights, isMirrored } = start

    // Option drags one side only.
    const isBoth = isMirrored !== event.altKey

    if (isPull(handle)) {
      const by: Vec3 = [side, height, way.dot(front) / size]

      this.#params.onFace(dragPull({ weights, handle, by, isMirrored: isBoth }))

      return
    }

    this.#params.onFace(dragFace({ weights, handle, side, height, isMirrored: isBoth }))
  }

  #pointOn(plane: Plane, event: PointerEvent): Vector3 {
    const { canvas, camera } = this.#params
    const ray = new Raycaster()

    ray.setFromCamera(pointerIn(canvas, event).clip, camera)

    return ray.ray.intersectPlane(plane, new Vector3()) ?? new Vector3()
  }

  /** Ends the drag. True when the press belonged to a dot. */
  release(): boolean {
    const isOwn = !isNil(this.#drag)

    if (isOwn) {
      this.#drag = null
      this.#params.canvas.style.cursor = 'grab'
    }

    return isOwn
  }

  dispose(): void {
    this.#hover(null)
    this.#ball.dispose()
    this.#plain.dispose()
    this.#active.dispose()
  }
}
