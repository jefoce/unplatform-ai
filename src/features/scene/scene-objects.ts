import { isNil } from 'lodash-es'
import { Box3, Group, type Object3D, type Scene, type Vector3 } from 'three'

import { bodyOf, lookingBody, movedBy, posedBody } from '@/core/scene/body-at'
import type { Vec3 } from '@/core/scene/camera-moves'
import { faceAt, jawOver } from '@/core/scene/face-motion'
import type { GroundedPose } from '@/core/scene/footing'
import { libraryItem, MANNEQUIN_ID } from '@/core/scene/library'
import { type ClipMoment, transformAt } from '@/core/scene/object-motion'
import { movedSoFar } from '@/core/scene/object-travel'
import type { PeopleLook } from '@/core/scene/scene-looks'
import type { SceneObject } from '@/core/scene/scene-object'
import { fleshLag } from '@/core/scene/skin-physics'

import { Character } from './character'
import { dressForDepth } from './depth-dress'
import { eulerOf, ItemFactory, moveJoints } from './item-meshes'
import { PoseFigure } from './pose-figure'

interface Entry {
  object: SceneObject
  node: Object3D
  character: Character | null
  figure: PoseFigure | null

  /** Bounds of the item before it is placed. */
  bounds: Box3
}

interface ObjectBounds {
  box: Box3
  node: Object3D
}

interface PlaceParams {
  moment: ClipMoment

  /** Place a person looks at. */
  lookOf: (object: SceneObject) => Vec3 | null
}

/** Keeps the three.js nodes in step with the list of scene objects. */
export class SceneObjects {
  readonly #entries = new Map<string, Entry>()
  readonly #factory = new ItemFactory()
  readonly #scene: Scene
  readonly #characterSource: Object3D
  #isSkeleton = false
  #isSolid = false

  /** Shown in its plain pose while the user bends it, without walking steps on top. */
  posingId: string | null = null

  /** Pictures and clips are saved as they play, whatever the user has open or selected. */
  isExporting = false

  /** One shot. Nobody is caught mid-breath. */
  isStill = false

  constructor(scene: Scene, characterSource: Object3D) {
    this.#scene = scene
    this.#characterSource = characterSource
  }

  sync(objects: readonly SceneObject[]): void {
    const ids = new Set<string>()

    for (const object of objects) {
      const entry = this.#entries.get(object.id)

      ids.add(object.id)

      if (entry?.object.itemId === object.itemId && entry.object.color === object.color) {
        entry.object = object
        this.#showMode(entry)

        continue
      }

      this.#remove(object.id)
      this.#insert(object)
    }

    for (const id of this.#entries.keys()) {
      if (!ids.has(id)) {
        this.#remove(id)
      }
    }
  }

  #insert(object: SceneObject): void {
    const isCharacter = object.itemId === MANNEQUIN_ID
    const item = libraryItem(object.itemId)
    let character: Character | null = null
    let figure: PoseFigure | null = null
    let node: Object3D = new Group()

    if (isCharacter) {
      character = new Character(this.#characterSource)
      node = character.root
    } else if (item) {
      node = this.#factory.build(item, object.color)
    }

    const bounds = new Box3().setFromObject(node)

    if (character) {
      figure = new PoseFigure(character)
      node.add(figure.root)
    }

    node.userData.objectId = object.id
    this.#scene.add(node)

    const entry = { object, node, character, figure, bounds }

    this.#entries.set(object.id, entry)
    this.#dress(entry)
    this.#showMode(entry)
  }

  #remove(id: string): void {
    const entry = this.#entries.get(id)

    if (entry) {
      this.#scene.remove(entry.node)
      entry.character?.dispose()
      this.#entries.delete(id)
    }
  }

  /** Joints only, or everything. */
  setSkeleton(isSkeleton: boolean): void {
    if (this.#isSkeleton === isSkeleton) {
      return
    }

    this.#isSkeleton = isSkeleton

    for (const entry of this.#entries.values()) {
      this.#showMode(entry)
    }
  }

  setLook(look: PeopleLook): void {
    for (const { character } of this.#entries.values()) {
      character?.setLook(look)
    }
  }

  /** Depth colors on everything. */
  setSolid(isSolid: boolean): void {
    if (this.#isSolid === isSolid) {
      return
    }

    this.#isSolid = isSolid

    for (const entry of this.#entries.values()) {
      this.#dress(entry)
    }
  }

  #dress(entry: Entry): void {
    if (entry.character) {
      entry.character.setSolid(this.#isSolid)
    } else {
      dressForDepth(entry.node, this.#isSolid)
    }
  }

  #showMode(entry: Entry): void {
    const { object, node, character, figure } = entry
    const isDrawn = !this.#isSkeleton || !isNil(character)

    character?.setFigureVisible(!this.#isSkeleton)
    figure?.setVisible(this.#isSkeleton)
    node.visible = isDrawn && object.isHidden !== true
  }

  /** Exactly the keys while the user poses. Otherwise as it is saved. */
  #bodyOf(object: SceneObject, { moment, lookOf }: PlaceParams): GroundedPose | null {
    const { body } = object

    if (!body) {
      return null
    }

    if (object.id === this.posingId && !this.isExporting) {
      return posedBody({ object, body, moment })
    }

    const person = { object, body, moment, isStill: this.isStill }

    return lookingBody({ ...person, look: lookOf(object) }, bodyOf(person))
  }

  place(params: PlaceParams): void {
    const { moment } = params

    for (const { object, node, character, figure } of this.#entries.values()) {
      const placed = this.#bodyOf(object, params)

      const { position, turnDeg, scale } = movedBy(
        transformAt(object, moment),
        placed?.offset ?? [0, 0, 0],
      )

      node.position.set(...position)
      node.rotation.copy(eulerOf(turnDeg))
      node.scale.set(...scale)

      if (character && object.body && placed) {
        const { body } = object
        const jawAt = jawOver(body, moment.clipSeconds)
        const lag = fleshLag(body, { moment, jawAt })

        character.setBuild(body.build)
        character.applyPose(placed.pose)
        character.applyFace(faceAt(body, { ...moment, eyes: placed.eyes }), lag)
        figure?.update()
      } else {
        moveJoints(node as Group, movedSoFar(object, moment))
      }
    }
  }

  /** What can be clicked: only what is drawn. */
  nodes(): Object3D[] {
    return [...this.#entries.values()]
      .map((entry) => {
        return entry.node
      })
      .filter((node) => {
        return node.visible
      })
  }

  /** Bounds of an item in its own space, with the node that places it. */
  boundsOf(id: string): ObjectBounds | null {
    const entry = this.#entries.get(id)

    if (!entry) {
      return null
    }

    return { box: entry.bounds, node: entry.node }
  }

  node(id: string): Object3D | undefined {
    return this.#entries.get(id)?.node
  }

  character(id: string): Character | null {
    return this.#entries.get(id)?.character ?? null
  }

  /** Distance from a point to the closest object, by its bounding box. */
  nearestTo(point: Vector3): number {
    let nearest = Number.POSITIVE_INFINITY

    for (const { node, bounds } of this.#entries.values()) {
      if (!node.visible) {
        continue
      }

      node.updateMatrixWorld()

      nearest = Math.min(
        nearest,
        bounds.clone().applyMatrix4(node.matrixWorld).distanceToPoint(point),
      )
    }

    return nearest
  }

  dispose(): void {
    for (const id of this.#entries.keys()) {
      this.#remove(id)
    }

    this.#factory.dispose()
  }
}
