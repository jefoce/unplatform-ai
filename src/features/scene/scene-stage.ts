import {
  Color,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

import type { PixelSize } from '@/core/media/geometry'
import type { SceneOutput } from '@/core/scene/clip'
import { type ClipMoment, clipMoment } from '@/core/scene/object-motion'
import { framingAt, type SceneDocument } from '@/core/scene/scene-document'
import { LIGHT_PRESETS } from '@/core/scene/scene-looks'
import { lookPlace, shotCameraAt } from '@/core/scene/shot-camera'
import { lengthVec, subVec } from '@/core/scene/vector'

import { BodyShapes } from './body-shapes'
import { canvasImage, canvasJpeg, nextTask } from './canvas-frame'
import { dressCharacter } from './character-look'
import { dressForDepth } from './depth-dress'
import { SceneObjects } from './scene-objects'
import { giveShapes } from './shaped-body'
import { StageLights } from './stage-lights'
import { Thumbnails } from './thumbnails'

const BACKGROUNDS = { grey: 0x9a9a9a, depth: 0x000000, skeleton: 0x000000 } satisfies Record<
  SceneOutput,
  number
>

export const CHARACTER_URL = '/scene/mannequin.glb'
const BODY_SHAPES_URL = '/scene/body-shapes.bin'

const NEAR = 0.05
const FAR = 400
const FLOOR_SIZE = 800

/** Gap between the inset and the edge, as a share of the picture width. */
export const INSET_MARGIN = 0.015
const DEPTH_SAMPLES = 24
const DEG = Math.PI / 180

export interface SceneSetup {
  document: SceneDocument
  output: SceneOutput
}

interface RenderFramesParams {
  setup: SceneSetup
  size: PixelSize
  frames: number
  signal: AbortSignal
  onProgress: (done: number) => void
}

interface RenderStillParams {
  setup: SceneSetup
  size: PixelSize
  at: number
}

/** Owns the WebGL context and draws one moment of the scene. */
export class SceneStage {
  readonly scene = new Scene()
  readonly renderer: WebGLRenderer
  readonly shotCamera = new PerspectiveCamera(30, 16 / 9, NEAR, FAR)
  readonly objects: SceneObjects
  readonly thumbnails: Thumbnails
  readonly #lights: StageLights
  readonly #ground = new MeshStandardMaterial({ color: 0x9a9a9a, roughness: 1 })
  readonly #floor: Mesh = new Mesh(new PlaneGeometry(FLOOR_SIZE, FLOOR_SIZE), this.#ground)

  readonly #background = new Color()
  #setup: SceneSetup | null = null

  /** Closest distance the depth output has to show, the same for the whole clip. */
  #depthNear = NEAR
  #shotDistance = 1

  private constructor(renderer: WebGLRenderer, character: Scene) {
    this.renderer = renderer
    renderer.setPixelRatio(1)
    renderer.shadowMap.enabled = true
    this.objects = new SceneObjects(this.scene, character)
    this.thumbnails = new Thumbnails(renderer, character)

    this.#floor.rotation.x = -Math.PI / 2
    this.#floor.receiveShadow = true
    this.scene.add(this.#floor)
    this.#lights = new StageLights(this.scene)
  }

  static async create(canvas: HTMLCanvasElement, characterUrl: string): Promise<SceneStage> {
    const renderer = new WebGLRenderer({ canvas, antialias: true })

    try {
      const [{ scene }, shapes] = await Promise.all([
        new GLTFLoader().loadAsync(characterUrl),
        BodyShapes.load(BODY_SHAPES_URL),
      ])

      giveShapes(scene, shapes)

      await dressCharacter(scene, renderer)

      return new SceneStage(renderer, scene as unknown as Scene)
    } catch (error) {
      renderer.dispose()

      throw error
    }
  }

  /** Takes a new scene. Cheap when only positions changed. */
  apply(setup: SceneSetup): void {
    const { document, output } = setup

    this.#setup = setup
    this.objects.isStill = document.format.mode === 'still'
    this.objects.sync(document.objects)
    this.objects.setLook(document.look)
    this.#lights.show(document.light)
    this.#ground.color.set(LIGHT_PRESETS[document.light].floor)
    this.showOutput(output)
    this.#depthNear = NEAR

    if (output === 'depth') {
      this.#depthNear = this.#nearestInClip()
    }
  }

  #backgroundOf(output: SceneOutput): number {
    if (output === 'grey' && this.#setup) {
      return LIGHT_PRESETS[this.#setup.document.light].background
    }

    return BACKGROUNDS[output]
  }

  /** Switches between grey, depth and joints without touching the scene itself. */
  showOutput(output: SceneOutput): void {
    const isDepth = output === 'depth'

    this.#background.set(this.#backgroundOf(output))
    this.scene.background = this.#background
    dressForDepth(this.#floor, isDepth)
    this.#floor.visible = output !== 'skeleton'
    this.objects.setSkeleton(output === 'skeleton')
    this.objects.setSolid(isDepth)
  }

  /** Depth spreads black to white between the closest thing in the clip and far away. */
  #nearestInClip(): number {
    let nearest = Number.POSITIVE_INFINITY

    for (let step = 0; step <= DEPTH_SAMPLES; step += 1) {
      const at = step / DEPTH_SAMPLES

      this.setMoment(this.momentAt(at))

      nearest = Math.min(
        nearest,
        this.#floorDepth(),
        this.objects.nearestTo(this.shotCamera.position),
      )
    }

    return Math.max(0.1, nearest * 0.9)
  }

  /** Depth of the closest floor inside the picture, at its bottom edge. */
  #floorDepth(): number {
    const halfView = (this.shotCamera.fov / 2) * DEG
    const pitch = Math.asin(-this.shotCamera.getWorldDirection(new Vector3()).y)
    const down = pitch + halfView

    if (down <= 0) {
      return Number.POSITIVE_INFINITY
    }

    return (this.shotCamera.position.y / Math.sin(down)) * Math.cos(halfView)
  }

  resize(size: PixelSize): void {
    const { width, height } = this.renderer.domElement

    if (width === size.width && height === size.height) {
      return
    }

    this.renderer.setSize(size.width, size.height, false)
    this.shotCamera.aspect = size.width / size.height
    this.shotCamera.updateProjectionMatrix()
  }

  momentAt(at: number): ClipMoment {
    return clipMoment(at, this.#setup?.document.format.seconds ?? 1)
  }

  /** Moves objects and the shot camera to one moment, without drawing. */
  setMoment(moment: ClipMoment): void {
    if (!this.#setup) {
      return
    }

    const { document } = this.#setup
    const state = shotCameraAt(document, moment)

    this.objects.place({
      moment,
      lookOf: (object) => {
        return lookPlace(document, { object, moment })
      },
    })

    this.shotCamera.position.set(...state.position)
    this.shotCamera.up.set(0, 1, 0)
    this.shotCamera.lookAt(...state.target)
    this.shotCamera.rotateZ(state.rollDeg * DEG)
    this.shotCamera.fov = state.fovDeg
    this.shotCamera.near = this.#depthNear
    this.shotCamera.updateProjectionMatrix()
    this.shotCamera.updateMatrixWorld()

    this.#shotDistance = lengthVec(subVec(state.target, state.position))
    this.#lights.aim(framingAt(document, moment.at))
  }

  /** How far the shot camera is from what it looks at. */
  shotDistance(): number {
    return this.#shotDistance
  }

  /** The camera picture in the corner of the free view. */
  drawInset(share: number): void {
    const { width, height } = this.renderer.domElement
    const margin = Math.round(width * INSET_MARGIN)
    const w = Math.round(width * share)
    const h = Math.round(height * share)
    const x = width - w - margin

    this.renderer.setScissorTest(true)
    this.renderer.setScissor(x, margin, w, h)
    this.renderer.setViewport(x, margin, w, h)
    this.draw()
    this.renderer.setScissorTest(false)
    this.renderer.setViewport(0, 0, width, height)
  }

  draw(camera: PerspectiveCamera = this.shotCamera): void {
    this.renderer.render(this.scene, camera)
  }

  /** A lost context draws nothing, so a render must fail instead of saving empty frames. */
  #checkContext(): void {
    if (this.renderer.getContext().isContextLost()) {
      throw new Error('The graphics card was reset. Reload the picture and try again')
    }
  }

  /** One full-quality picture of a moment. */
  renderStill(params: RenderStillParams): Blob {
    const { setup, size, at } = params

    this.objects.isExporting = true

    try {
      this.resize(size)
      this.apply(setup)
      this.setMoment(this.momentAt(at))
      this.draw()
      this.#checkContext()

      return canvasImage(this.renderer.domElement, 'image/png')
    } finally {
      this.objects.isExporting = false
    }
  }

  /** Renders every frame by number, never by clock, so no frame is dropped. */
  async renderFrames(params: RenderFramesParams): Promise<Blob[]> {
    this.objects.isExporting = true

    try {
      return await this.#drawFrames(params)
    } finally {
      this.objects.isExporting = false
    }
  }

  async #drawFrames(params: RenderFramesParams): Promise<Blob[]> {
    const { setup, size, frames, signal, onProgress } = params
    const blobs: Blob[] = []

    this.resize(size)
    this.apply(setup)

    for (let frame = 0; frame < frames; frame += 1) {
      signal.throwIfAborted()

      this.setMoment(this.momentAt(frame / Math.max(1, frames - 1)))

      this.draw()
      this.#checkContext()
      blobs.push(canvasJpeg(this.renderer.domElement))
      onProgress(frame + 1)

      // Lets the page paint progress and handle Close.
      await nextTask()
    }

    return blobs
  }

  dispose(): void {
    this.objects.dispose()
    this.thumbnails.dispose()
    this.#floor.geometry.dispose()
    this.#ground.dispose()
    this.#lights.dispose()
    this.renderer.dispose()
  }
}
