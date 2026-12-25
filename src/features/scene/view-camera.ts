import { MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

import type { CameraFraming, Vec3 } from '@/core/scene/camera-moves'

import type { Character } from './character'
import { vecOf } from './joint-edits'
import type { SceneStage } from './scene-stage'
import type { SceneView } from './scene-tools'

const UP = new Vector3(0, 1, 0)
const NEAR = 0.05
const FACE_DISTANCE = 0.54

interface ViewCenter {
  distance: number
  target: Vector3
}

/** The camera the user looks through: the one of the clip, or a free one. */
export class ViewCamera {
  readonly camera = new PerspectiveCamera(45, 16 / 9, NEAR, 1000)
  readonly #stage: SceneStage
  readonly #orbit: OrbitControls
  readonly #onFreeView: () => void
  #view: SceneView = 'shot'

  constructor(stage: SceneStage, onFreeView: () => void) {
    this.#stage = stage
    this.#onFreeView = onFreeView
    this.#orbit = new OrbitControls(this.camera, stage.renderer.domElement)
    this.#orbit.maxPolarAngle = Math.PI * 0.495
    this.#orbit.addEventListener('change', this.#handleOrbit)
  }

  get view(): SceneView {
    return this.#view
  }

  setView(view: SceneView): void {
    if (view === 'free' && this.#view === 'shot') {
      this.#view = view
      this.#stepBack()
    }

    this.#view = view
  }

  /** Off while something else follows the pointer. */
  setOrbit(isEnabled: boolean): void {
    this.#orbit.enabled = isEnabled
  }

  /** Follows the shot camera until the user turns the view. */
  update(): void {
    const { shotCamera } = this.#stage

    this.camera.aspect = shotCamera.aspect
    this.camera.near = NEAR

    if (this.#view === 'shot') {
      this.camera.position.copy(shotCamera.position)
      this.camera.quaternion.copy(shotCamera.quaternion)
      this.camera.fov = shotCamera.fov

      // Depth spreads its greys from here, so the preview looks like the saved file.
      this.camera.near = shotCamera.near
      this.#orbit.target.copy(this.#lookingAt().target)
    }

    this.camera.updateProjectionMatrix()
    this.camera.updateMatrixWorld()
  }

  /** A little behind the shot camera, so the scene and the camera are both visible. */
  #stepBack(): void {
    const { distance, target } = this.#lookingAt()
    const offset = this.camera.position.clone().sub(target)

    this.camera.position.copy(target).add(offset.multiplyScalar(1.7))
    this.camera.position.y += distance * 0.35 + 0.5
    this.camera.position.x += distance * 0.5
    this.#orbit.target.copy(target)
    this.#orbit.update()
  }

  /** Turns the free view to something: a whole object or a face. */
  focus(target: Vector3, distance: number): void {
    const direction = this.camera.getWorldDirection(new Vector3()).negate()

    this.#view = 'free'
    this.#orbit.target.copy(target)
    this.camera.position.copy(target).addScaledVector(direction, distance)
    this.#orbit.update()
    this.#onFreeView()
  }

  /** Face to face with a mannequin. */
  focusFace(character: Character): void {
    const { root, rig, raised } = character
    const head = rig.place('head').clone()
    const turn = rig.turned('head')
    const size = root.scale.y

    head.y += raised
    root.updateMatrixWorld()
    root.localToWorld(head.addScaledVector(UP.clone().applyQuaternion(turn), 0.05))

    const front = new Vector3(0.18, 0.05, 1)
      .applyQuaternion(turn)
      .applyQuaternion(root.getWorldQuaternion(new Quaternion()))
      .normalize()

    this.camera.fov = 34
    this.camera.position.copy(head).add(front)
    this.camera.lookAt(head)
    this.focus(head, FACE_DISTANCE * size)
  }

  #lookingAt(): ViewCenter {
    const distance = this.#stage.shotDistance()
    const direction = this.camera.getWorldDirection(new Vector3())

    return {
      distance,
      target: this.camera.position.clone().addScaledVector(direction, distance),
    }
  }

  /** The current view as a camera start. */
  framing(): CameraFraming {
    const offset = this.camera.position.clone().sub(this.#orbit.target)
    const distance = MathUtils.clamp(offset.length(), 0.2, 50)

    return {
      distance,
      target: vecOf(this.#orbit.target),
      azimuthDeg: MathUtils.radToDeg(Math.atan2(offset.x, offset.z)),
      elevationDeg: MathUtils.clamp(
        MathUtils.radToDeg(Math.asin(offset.y / offset.length())),
        -85,
        85,
      ),
      fovDeg: this.camera.fov,
    }
  }

  /** Point on the floor in the middle of the view, where new objects appear. */
  center(): Vec3 {
    return [this.#orbit.target.x, 0, this.#orbit.target.z]
  }

  /** Turning the view while looking through the camera steps out of it. */
  readonly #handleOrbit = (): void => {
    if (this.#view === 'shot') {
      this.#view = 'free'
      this.#onFreeView()
    }
  }

  dispose(): void {
    this.#orbit.dispose()
  }
}
