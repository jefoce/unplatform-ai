import { isNil } from 'lodash-es'
import { Group, MathUtils, Object3D, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import { TransformControls } from 'three/addons/controls/TransformControls.js'

import { isPoseLimb, type PoseJoint, sideOf, type TrunkJoint } from '@/core/scene/body-pose'
import type { Vec3 } from '@/core/scene/camera-moves'
import type { ObjectTransform } from '@/core/scene/scene-object'

import type { EditorEvents, EditorState } from './editor-types'
import { FaceTool } from './face-tool'
import { FreeHelpers } from './free-helpers'
import { eulerOf } from './item-meshes'
import { vecOf } from './joint-edits'
import { JointHandles } from './joint-handles'
import { type JointTurn, poseTurnedTo, poseWithTurn } from './joint-turn'
import { pointerIn, PosePointer, type PosingTarget } from './pose-pointer'
import type { SceneStage } from './scene-stage'
import type { SceneTool } from './scene-tools'
import { SelectionBoxes } from './selection-boxes'
import { objectIdOf } from './stage-helpers'
import { ViewCamera } from './view-camera'

const CLICK_PIXELS = 4

export const MOVE_SNAP = 0.25
const TURN_SNAP = MathUtils.degToRad(15)
const SIZE_SNAP = 0.1
const JOINT_RING_SIZE = 0.55
const UP = new Vector3(0, 1, 0)

/**
 * Click to select, a gizmo for objects, dots and rings for joints. The gizmo
 * holds an empty proxy, so walk cycles and loops never leak into stored values.
 */
export class StageEditor {
  readonly view: ViewCamera
  readonly #stage: SceneStage
  readonly #gizmo: TransformControls
  readonly #proxy = new Object3D()
  readonly #helpers = new Group()
  readonly #freeHelpers: FreeHelpers
  readonly #handles = new JointHandles()
  readonly #boxes = new SelectionBoxes()
  readonly #pointer: PosePointer
  readonly #faceDots: FaceTool
  readonly #events: EditorEvents
  readonly #down = new Vector2()
  #isEnabled = false
  #lift = 0
  #jointTurn: JointTurn | null = null
  #posing: PosingTarget | null = null

  constructor(stage: SceneStage, events: EditorEvents) {
    const canvas = stage.renderer.domElement

    this.#stage = stage
    this.#events = events

    // Joints listen first, so a press on one never turns the view.
    canvas.addEventListener('pointerdown', this.#handleDown, { capture: true })
    this.view = new ViewCamera(stage, events.onFreeView)

    this.#pointer = new PosePointer({
      canvas,
      camera: this.view.camera,
      handles: this.#handles,
      onJoint: events.onJoint,
      onPose: events.onPose,
    })

    this.#faceDots = new FaceTool({
      canvas,
      camera: this.view.camera,
      onFace: events.onFace,
      onPose: events.onPose,
    })

    canvas.addEventListener('pointermove', this.#handleMove)
    canvas.addEventListener('pointerup', this.#handleUp)
    canvas.addEventListener('pointercancel', this.#handleUp)

    this.#gizmo = new TransformControls(this.view.camera, canvas)
    this.#gizmo.showE = false
    this.#gizmo.showXYZE = false
    this.#gizmo.addEventListener('dragging-changed', this.#handleGizmo)
    this.#gizmo.addEventListener('objectChange', this.#handleProxyChange)

    this.#freeHelpers = new FreeHelpers(stage.shotCamera)

    this.#helpers.add(
      this.#freeHelpers.root,
      this.#proxy,
      this.#gizmo.getHelper(),
      this.#handles.root,
      this.#faceDots.root,
      this.#boxes.root,
    )

    stage.scene.add(this.#helpers)
  }

  apply(state: EditorState): void {
    const { view, isSnapping, posing, joint } = state

    this.view.setView(view)
    this.#posing = posing
    this.#handles.show(posing?.character ?? null, joint)
    this.#pointer.setTarget(posing)
    this.#faceDots.setTarget(state.facing)
    this.#stage.objects.posingId = objectIdOf(posing?.character.root ?? null)
    this.#snap(isSnapping)
    this.#boxes.show(this.#stage.objects, state.outlined)
    this.#freeHelpers.showPath(state.path)

    // The gizmo in hand must not move under the pointer.
    if (!this.#gizmo.dragging) {
      this.#hold(state)
    }
  }

  #snap(isSnapping: boolean): void {
    const isTurnSnapping = isSnapping && isNil(this.#posing)
    const move = isSnapping ? MOVE_SNAP : null
    const turn = isTurnSnapping ? TURN_SNAP : null
    const size = isSnapping ? SIZE_SNAP : null

    this.#gizmo.setTranslationSnap(move)
    this.#gizmo.setRotationSnap(turn)
    this.#gizmo.setScaleSnap(size)
  }

  #hold(state: EditorState): void {
    const { tool, transform, posing, joint } = state

    this.#jointTurn = null
    this.#lift = state.lift

    if (!isNil(posing) && !isNil(joint)) {
      this.#holdJoint(posing, joint)
    } else if (isNil(transform) || tool === 'pose') {
      this.#gizmo.detach()
    } else {
      this.#holdObject(transform, tool)
    }
  }

  #holdObject(transform: ObjectTransform, tool: Exclude<SceneTool, 'pose'>): void {
    const space = tool === 'translate' ? 'world' : 'local'

    this.#proxy.position.set(...transform.position)
    this.#proxy.position.y += this.#lift
    this.#proxy.rotation.copy(eulerOf(transform.turnDeg))
    this.#proxy.scale.set(...transform.scale)
    this.#gizmo.setMode(tool)
    this.#gizmo.setSpace(space)
    this.#gizmo.setSize(0.9)
    this.#gizmo.attach(this.#proxy)
  }

  /** Rings follow the body: around the bone of a limb, along the trunk otherwise. */
  #holdJoint(target: PosingTarget, joint: PoseJoint): void {
    const { character, pose } = target
    const rig = character.prepare(pose)

    let turn = rig.turned(joint)

    if (isPoseLimb(joint)) {
      turn = turn.setFromUnitVectors(UP, new Vector3(...pose.limbs[joint]).normalize())
    }

    character.root.updateMatrixWorld()
    this.#proxy.position.copy(this.#handles.worldPlace(joint))
    this.#proxy.quaternion.copy(character.root.getWorldQuaternion(new Quaternion()).multiply(turn))
    this.#proxy.scale.set(1, 1, 1)
    this.#gizmo.setMode('rotate')
    this.#gizmo.setSpace('local')
    this.#gizmo.setSize(JOINT_RING_SIZE)
    this.#gizmo.attach(this.#proxy)
    this.#jointTurn = { target, joint, start: this.#proxy.quaternion.clone() }
  }

  focusFace(id: string): void {
    const character = this.#stage.objects.character(id)

    if (character) {
      this.view.focusFace(character)
    }
  }

  /** Draws the view. A plain one shows nothing the user can grab. */
  draw(isPlain: boolean): void {
    this.view.update()

    if (isPlain) {
      this.#stage.draw(this.view.camera)

      return
    }

    this.#handles.update(this.view.camera)
    this.#faceDots.update(this.view.camera)
    this.#freeHelpers.update(this.view.view === 'free' && !this.#faceDots.isOpen)
    this.#helpers.visible = true
    this.#stage.draw(this.view.camera)
    this.#helpers.visible = false
  }

  /** Off while a clip renders. */
  setEnabled(isEnabled: boolean): void {
    this.view.setOrbit(isEnabled)
    this.#gizmo.enabled = isEnabled
    this.#isEnabled = isEnabled
    this.#helpers.visible = false
  }

  readonly #handleGizmo = (event: DraggingEvent): void => {
    this.view.setOrbit(event.value !== true)
  }

  readonly #handleProxyChange = (): void => {
    if (this.#jointTurn) {
      const { joint } = this.#jointTurn

      this.#events.onPose(poseTurnedTo(this.#jointTurn, this.#proxy.quaternion), sideOf(joint))

      return
    }

    const { position, rotation, scale } = this.#proxy

    this.#events.onTransform({
      position: [position.x, position.y - this.#lift, position.z],
      turnDeg: [
        MathUtils.radToDeg(rotation.x),
        MathUtils.radToDeg(rotation.y),
        MathUtils.radToDeg(rotation.z),
      ],
      scale: vecOf(scale.clone().clampScalar(0.01, 100)),
    })
  }

  /** Sets the exact turn of a trunk joint. Arms and legs attached to it go along. */
  setJointTurn(joint: TrunkJoint, turnDeg: Vec3): void {
    if (this.#posing) {
      this.#events.onPose(poseWithTurn(this.#posing, { joint, turnDeg }), sideOf(joint))
    }
  }

  readonly #handleDown = (event: PointerEvent): void => {
    this.#down.set(event.clientX, event.clientY)

    // The rings appear right under the pointer, so they must not take the same press.
    if (!this.#isEnabled || !isNil(this.#gizmo.axis)) {
      return
    }

    if (this.#faceDots.press(event) || this.#pointer.press(event)) {
      this.view.setOrbit(false)
      this.#gizmo.enabled = false
    }
  }

  readonly #handleMove = (event: PointerEvent): void => {
    if (!this.#isEnabled || this.#gizmo.dragging) {
      return
    }

    if (this.#faceDots.isOpen) {
      this.#faceDots.move(event)
    } else {
      this.#pointer.move(event)
    }
  }

  /** A click selects. A drag only turns the view or moves the gizmo. */
  readonly #handleUp = (event: PointerEvent): void => {
    if (!this.#isEnabled) {
      return
    }

    const isCancel = event.type === 'pointercancel'

    this.view.setOrbit(true)
    this.#gizmo.enabled = true

    const isDrag = this.#down.distanceTo(new Vector2(event.clientX, event.clientY)) > CLICK_PIXELS

    const isOwn = this.#faceDots.release() || this.#pointer.release()

    // Only a plain click selects, not the right button and not a touch the system took over.
    if (isOwn || isDrag || isCancel || event.button !== 0 || !isNil(this.#gizmo.axis)) {
      return
    }

    const ray = new Raycaster()

    ray.setFromCamera(pointerIn(this.#stage.renderer.domElement, event).clip, this.view.camera)

    const [hit] = ray.intersectObjects(this.#stage.objects.nodes(), true)

    this.#events.onSelect(objectIdOf(hit?.object ?? null), event.shiftKey)
  }

  dispose(): void {
    const canvas = this.#stage.renderer.domElement

    canvas.removeEventListener('pointerdown', this.#handleDown, { capture: true })
    canvas.removeEventListener('pointermove', this.#handleMove)
    canvas.removeEventListener('pointerup', this.#handleUp)
    canvas.removeEventListener('pointercancel', this.#handleUp)
    this.#gizmo.detach()
    this.#gizmo.dispose()
    this.view.dispose()
    this.#freeHelpers.dispose()
    this.#handles.dispose()
    this.#boxes.dispose()
    this.#faceDots.dispose()
    this.#stage.scene.remove(this.#helpers)
  }
}

interface DraggingEvent {
  value: unknown
}
