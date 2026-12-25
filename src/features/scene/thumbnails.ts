import { isEmpty } from 'lodash-es'
import {
  Box3,
  Color,
  MathUtils,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  type WebGLRenderer,
} from 'three'

import type { BodyPose } from '@/core/scene/body-pose'
import type { CameraFraming } from '@/core/scene/camera-moves'
import { CLIP_START } from '@/core/scene/clip'
import { softPart } from '@/core/scene/face-stretches'
import { libraryItem, MANNEQUIN_ID } from '@/core/scene/library'
import { transformAt } from '@/core/scene/object-motion'
import { posePreset } from '@/core/scene/pose-presets'
import { LIGHT_PRESETS, type LightId } from '@/core/scene/scene-looks'
import type { SceneObject } from '@/core/scene/scene-object'
import type { FaceWeights } from '@/core/scene/scene-preset'
import type { LibraryItem } from '@/core/scene/shapes'

import { Character } from './character'
import { eulerOf, ItemFactory } from './item-meshes'
import { StageLights } from './stage-lights'

const WIDTH = 176
const HEIGHT = 176
const BACKGROUND = 0x3a3b3f

/** A body fills its box less than a solid object does. */
const BODY_ZOOM = 1.05

interface ItemPicture {
  kind: 'item'
  itemId: string
}

interface PosePicture {
  kind: 'pose'
  pose: BodyPose
}

interface FacePicture {
  kind: 'face'
  weights: FaceWeights
  pose?: BodyPose
}

interface FramingPicture {
  kind: 'framing'
  framing: CameraFraming
}

interface ScenePicture {
  kind: 'scene'
  objects: readonly SceneObject[]
  framing: CameraFraming
}

interface LightPicture {
  kind: 'light'
  light: LightId
}

/** What a tile shows. */
export type PictureSource =
  ItemPicture | PosePicture | FacePicture | FramingPicture | ScenePicture | LightPicture

const NO_ITEM: LibraryItem = { id: '', title: '', parts: [] }
const NEUTRAL: FaceWeights = {}

const FACE_VIEW: CameraFraming = {
  target: [0, 1.565, 0.03],
  distance: 0.62,
  azimuthDeg: 14,
  elevationDeg: 2,
  fovDeg: 24,
}

/** Room for long noses, big ears and hands. */
const STRETCH_VIEW: CameraFraming = {
  ...FACE_VIEW,
  target: [0, 1.57, 0.05],
  distance: 0.95,
  azimuthDeg: 20,
}

/** Draws small pictures of items, poses and faces with the same renderer the scene uses. */
export class Thumbnails {
  readonly #renderer: WebGLRenderer
  readonly #scene = new Scene()
  readonly #camera = new PerspectiveCamera(28, WIDTH / HEIGHT, 0.05, 600)
  readonly #factory = new ItemFactory()
  readonly #character: Character
  readonly #source: Object3D
  readonly #lights: StageLights
  readonly #canvas = document.createElement('canvas')

  constructor(renderer: WebGLRenderer, characterSource: Object3D) {
    this.#renderer = renderer
    this.#source = characterSource
    this.#character = new Character(characterSource)
    this.#canvas.width = WIDTH
    this.#canvas.height = HEIGHT
    this.#lights = new StageLights(this.#scene)
    this.#lights.keepShadows(false)
  }

  /**
   * Draws into a corner of the visible canvas and copies it out. The caller draws
   * the real frame right after, so the user never sees it.
   */
  draw(source: PictureSource): string {
    const nodes = this.#nodesOf(source)

    this.#scene.add(...nodes)
    this.#lightUp(source)
    this.#aim(source, nodes)

    const { domElement } = this.#renderer

    this.#renderer.setViewport(0, 0, WIDTH, HEIGHT)
    this.#renderer.render(this.#scene, this.#camera)
    this.#renderer.setViewport(0, 0, domElement.width, domElement.height)
    this.#scene.remove(...nodes)

    this.#canvas
      .getContext('2d')
      ?.drawImage(domElement, 0, domElement.height - HEIGHT, WIDTH, HEIGHT, 0, 0, WIDTH, HEIGHT)

    return this.#canvas.toDataURL('image/jpeg', 0.85)
  }

  #lightUp(source: PictureSource): void {
    let light: LightId = 'day'
    let background = BACKGROUND

    if (source.kind === 'light') {
      light = source.light
      background = LIGHT_PRESETS[light].background
    }

    this.#lights.show(light)
    this.#scene.background = new Color(background)
  }

  #nodesOf(source: PictureSource): Object3D[] {
    if (source.kind === 'scene') {
      return source.objects.map((object) => {
        return this.#placed(object)
      })
    }

    if (source.kind === 'item' && source.itemId !== MANNEQUIN_ID) {
      return [this.#factory.build(libraryItem(source.itemId) ?? NO_ITEM, 'white')]
    }

    this.#character.applyPose(posePreset('stand').pose)

    if ((source.kind === 'pose' || source.kind === 'face') && source.pose) {
      this.#character.applyPose(source.pose)
    }

    const face = source.kind === 'face' ? source.weights : NEUTRAL

    this.#character.applyFace(face)

    return [this.#character.root]
  }

  #placed(object: SceneObject): Object3D {
    const { position, turnDeg, scale } = transformAt(object, CLIP_START)
    const item = libraryItem(object.itemId)
    let node: Object3D

    if (object.body) {
      const character = new Character(this.#source)
      const [first] = object.body.poseKeys

      character.applyPose(first?.pose ?? posePreset('stand').pose)
      node = character.root
    } else {
      node = this.#factory.build(item ?? NO_ITEM, object.color)
    }

    node.position.set(...position)
    node.rotation.copy(eulerOf(turnDeg))
    node.scale.set(...scale)

    return node
  }

  #aim(source: PictureSource, nodes: Object3D[]): void {
    if (source.kind === 'framing' || source.kind === 'scene') {
      this.#look(source.framing)
    } else if (source.kind === 'face' && !isEmpty(softPart(source.weights))) {
      this.#look(STRETCH_VIEW)
    } else if (source.kind === 'face' || source.kind === 'light') {
      this.#look(FACE_VIEW)
    } else if (source.kind === 'pose') {
      this.#fitBody()
    } else {
      this.#fitBox(new Box3().setFromObject(nodes[0] ?? this.#character.root))
    }
  }

  #look(framing: CameraFraming): void {
    const azimuth = MathUtils.degToRad(framing.azimuthDeg)
    const elevation = MathUtils.degToRad(framing.elevationDeg)
    const target = new Vector3(...framing.target)

    this.#camera.fov = framing.fovDeg

    this.#camera.position.set(
      Math.sin(azimuth) * Math.cos(elevation),
      Math.sin(elevation),
      Math.cos(azimuth) * Math.cos(elevation),
    )

    this.#camera.position.multiplyScalar(framing.distance).add(target)
    this.#camera.lookAt(target)
    this.#camera.updateProjectionMatrix()
    this.#lights.aim(framing)
  }

  /** Joints give the real size of a posed body. A skinned mesh reports its rest size. */
  #fitBody(): void {
    const { rig, raised } = this.#character
    const box = new Box3()

    for (const bone of ['head', 'pelvis', 'middle_03_l', 'middle_03_r', 'ball_l', 'ball_r']) {
      box.expandByPoint(rig.place(bone))
    }

    box.translate(new Vector3(0, raised, 0)).expandByScalar(0.14)
    this.#fitBox(box, BODY_ZOOM)
  }

  #fitBox(box: Box3, zoom = 1): void {
    const center = box.getCenter(new Vector3())
    const radius = box.getSize(new Vector3()).length() / 2

    this.#look({
      target: [center.x, center.y, center.z],
      distance: radius / Math.sin(MathUtils.degToRad(14)) / zoom,
      azimuthDeg: 32,
      elevationDeg: 14,
      fovDeg: 28,
    })
  }

  dispose(): void {
    this.#factory.dispose()
  }
}
