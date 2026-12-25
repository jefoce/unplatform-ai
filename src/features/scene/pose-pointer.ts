import { isNil } from 'lodash-es'
import { type PerspectiveCamera, Plane, Raycaster, Vector2, Vector3 } from 'three'

import { restedArms } from '@/core/scene/body-contact'
import {
  type BodyPose,
  type HandSide,
  type PoseJoint,
  type PoseLimb,
  sideOf,
} from '@/core/scene/body-pose'
import { withinJoints } from '@/core/scene/joint-limits'
import { freeLegs } from '@/core/scene/leg-contact'

import type { Character } from './character'
import { canDrag, dragJoint } from './joint-edits'
import type { JointHandles } from './joint-handles'
import { layHand } from './resting-hand'

/** The mannequin being posed, with the pose of the current moment. */
export interface PosingTarget {
  character: Character
  pose: BodyPose
}

interface PosePointerParams {
  canvas: HTMLCanvasElement
  camera: PerspectiveCamera
  handles: JointHandles
  onJoint: (joint: PoseJoint) => void
  onPose: (pose: BodyPose, moving?: HandSide) => void
}

interface JointDrag {
  bone: string
  plane: Plane
  offset: Vector3
  raised: number

  /** Twist of the dragged hand at the start. */
  twist: number
}

/** Dragging these moves a whole arm by its hand. */
const HAND_BONES: Partial<Record<string, HandSide>> = { hand_l: 'left', hand_r: 'right' }

const DRAG_PIXELS = 3

/** Pointer to canvas position, both in -1..1 and in screen pixels. */
export function pointerIn(canvas: HTMLCanvasElement, event: PointerEvent): PointerSpot {
  const box = canvas.getBoundingClientRect()
  const x = event.clientX - box.left
  const y = event.clientY - box.top

  return {
    x,
    y,
    width: box.width,
    height: box.height,
    clip: new Vector2((x / box.width) * 2 - 1, 1 - (y / box.height) * 2),
  }
}

interface PointerSpot {
  x: number
  y: number
  width: number
  height: number
  clip: Vector2
}

/** Click a joint to select it, drag a hand, foot, elbow or knee to move it. */
export class PosePointer {
  readonly #params: PosePointerParams
  readonly #down = new Vector2()
  #target: PosingTarget | null = null
  #drag: JointDrag | null = null
  #isMoving = false

  constructor(params: PosePointerParams) {
    this.#params = params
  }

  get isDragging(): boolean {
    return !isNil(this.#drag)
  }

  setTarget(target: PosingTarget | null): void {
    this.#target = target
  }

  /** Takes the press when it lands on a joint. */
  press(event: PointerEvent): boolean {
    const { canvas, camera, handles, onJoint } = this.#params
    const handle = handles.hit({ camera, ...pointerIn(canvas, event) })

    if (!handle || !this.#target) {
      return false
    }

    onJoint(handle.joint)

    const place = handles.worldPlace(handle.bone)
    const facing = camera.getWorldDirection(new Vector3())

    const drag: JointDrag = {
      bone: handle.bone,
      plane: new Plane().setFromNormalAndCoplanarPoint(facing, place),
      offset: new Vector3(),
      raised: this.#target.character.raised,
      twist: this.#target.pose.twists[handle.joint as PoseLimb] ?? 0,
    }

    // The joint keeps its distance to the pointer, so it never jumps on press.
    drag.offset.copy(place).sub(this.#pointOn(drag.plane, event) ?? place)

    canvas.setPointerCapture(event.pointerId)
    this.#down.set(event.clientX, event.clientY)
    this.#drag = drag
    this.#isMoving = false

    return true
  }

  move(event: PointerEvent): void {
    const { canvas, camera, handles } = this.#params

    if (!this.#drag) {
      const handle = handles.hit({ camera, ...pointerIn(canvas, event) })

      const isOnJoint = !isNil(handle)
      const cursor = isOnJoint ? 'pointer' : ''

      handles.setHovered(handle?.bone ?? null)
      canvas.style.cursor = cursor

      return
    }

    const moved = this.#down.distanceTo(new Vector2(event.clientX, event.clientY))

    this.#isMoving ||= moved > DRAG_PIXELS

    if (this.#isMoving && canDrag(this.#drag.bone)) {
      this.#dragTo(this.#drag, event)
    }
  }

  #dragTo(drag: JointDrag, event: PointerEvent): void {
    const point = this.#pointOn(drag.plane, event)

    if (!point || !this.#target) {
      return
    }

    const { character, pose } = this.#target
    const target = character.root.worldToLocal(point.add(drag.offset))

    target.y -= drag.raised

    const dragged = dragJoint({ pose, bone: drag.bone, target, rig: character.prepare(pose) })
    const side = HAND_BONES[drag.bone]

    const { build } = character.rig

    // What the user holds gives way. The other arm or leg stays where it is.
    if (isNil(side)) {
      const moving = sideOf(drag.bone)
      const free = freeLegs({ pose: withinJoints(dragged), build, moving })

      this.#params.onPose(restedArms({ pose: free, build, moving }), moving)

      return
    }

    const rested = restedArms({ pose: withinJoints(dragged), build, moving: side })

    this.#params.onPose(
      layHand({ pose: rested, side, startTwist: drag.twist, rig: character.prepare(rested) }),
      side,
    )
  }

  #pointOn(plane: Plane, event: PointerEvent): Vector3 | null {
    const ray = new Raycaster()

    ray.setFromCamera(pointerIn(this.#params.canvas, event).clip, this.#params.camera)

    return ray.ray.intersectPlane(plane, new Vector3())
  }

  /** Ends the drag. True when the press belonged to a joint. */
  release(): boolean {
    const isOwn = this.isDragging

    this.#drag = null

    return isOwn
  }

  clear(): void {
    this.#target = null
    this.#drag = null
    this.#params.handles.setHovered(null)
    this.#params.canvas.style.cursor = ''
  }
}
