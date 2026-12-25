import { isNil } from 'lodash-es'
import { Group, Mesh, type Object3D, Vector3 } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'

import type { BodyBuild } from '@/core/scene/body-build'
import type { BodyPose } from '@/core/scene/body-pose'
import { floorRaise } from '@/core/scene/body-reach'
import type { PeopleLook } from '@/core/scene/scene-looks'
import type { FaceWeights } from '@/core/scene/scene-preset'
import {
  gripPulls,
  NO_LAG,
  type SkinField,
  skinFieldOf,
  type SkinLag,
} from '@/core/scene/skin-field'
import { withReactions } from '@/core/scene/skin-reactions'
import { warpPoint } from '@/core/scene/skin-warp'

import { handsOnHead, headMatrix, isHolding } from './hand-touch'
import { PartMaterials } from './head-materials'
import { vecOf } from './joint-edits'
import { Rig } from './rig'
import { ShapedBody } from './shaped-body'
import type { SkinMaterial } from './skin-material'
import { SkinUniforms } from './skin-uniforms'

/** Vertex attribute with the number of a point in the face scan. */
const SCAN_ID = '_vid'

interface FaceSpot {
  mesh: Mesh
  index: number
}

function moveMuscles(part: Mesh, face: FaceWeights): void {
  const byName = new Map(Object.entries(face))

  for (const [name, index] of Object.entries(part.morphTargetDictionary ?? {})) {
    if (!isNil(part.morphTargetInfluences)) {
      part.morphTargetInfluences[index] = byName.get(name) ?? 0
    }
  }
}

/** One mannequin with its own skeleton and face. Geometry is shared. */
export class Character {
  readonly root = new Group()
  readonly rig: Rig
  readonly #figure: Object3D
  readonly #faces: Mesh[] = []
  readonly #soft: Mesh[] = []
  readonly #materials: PartMaterials[] = []
  readonly #bend = new SkinUniforms()
  readonly #spots = new Map<number, FaceSpot>()
  readonly #body: ShapedBody
  #skin: SkinMaterial | null = null
  #skinPart: Mesh | null = null
  #isSolid = false
  #lag: SkinLag = NO_LAG

  /** Pose the hands had when the skin was last computed. */
  #facedPose: BodyPose | null = null
  #look: PeopleLook = 'clay'
  #pose: BodyPose | null = null
  #weights: FaceWeights | null = null

  constructor(source: Object3D) {
    this.#figure = clone(source)
    this.#body = new ShapedBody(this.#figure)
    this.rig = new Rig(this.#figure)
    this.root.add(this.#figure)

    this.root.traverse((node) => {
      // A moved bone can leave the rest-pose bounds, so skinned parts always draw.
      node.frustumCulled = false
      const isSoft = node.userData.isSoft === true

      node.castShadow = !isSoft
      node.receiveShadow = !isSoft && node.userData.isInner !== true

      if (node instanceof Mesh) {
        this.#readPart(node, isSoft)
      }
    })
  }

  #readPart(part: Mesh, isSoft: boolean): void {
    const isHead = !isNil(part.morphTargetDictionary)

    if (isHead) {
      this.#faces.push(part)
    }

    if (isSoft) {
      this.#soft.push(part)
    }

    // Every head bends in its own way, so it gets its own materials.
    const uniforms = isHead ? this.#bend : null
    const materials = new PartMaterials(part, uniforms)

    if (materials.skin) {
      this.#skin = materials.skin
      this.#skinPart = part
    }

    this.#materials.push(materials)
    materials.wear(this.#look, this.#isSolid)
  }

  #dress(): void {
    for (const materials of this.#materials) {
      materials.wear(this.#look, this.#isSolid)
    }
  }

  setLook(look: PeopleLook): void {
    if (look === this.#look) {
      return
    }

    this.#look = look
    this.#skin?.setLook(look)
    this.#dress()
  }

  /** Depth colors, without lashes and wet edges, which would be solid shapes there. */
  setSolid(isSolid: boolean): void {
    if (isSolid === this.#isSolid) {
      return
    }

    this.#isSolid = isSolid
    this.#dress()

    for (const part of this.#soft) {
      part.visible = !isSolid
    }
  }

  /** Height the figure was raised by, so its lowest part stands on the floor. */
  get raised(): number {
    return this.#figure.position.y
  }

  /** Muscles, stretch effects and the hands on the skin. The pose comes first. */
  applyFace(weights: FaceWeights, lag: SkinLag = NO_LAG): void {
    const isSame = weights === this.#weights && lag === this.#lag

    if (isSame && this.#pose === this.#facedPose) {
      return
    }

    this.#weights = weights
    this.#lag = lag
    this.#facedPose = this.#pose

    const field = this.#fieldOf(weights, lag)
    const face = withReactions(weights, field)

    this.#bend.set(field)
    this.#skin?.setMuscles(face)

    for (const part of this.#faces) {
      moveMuscles(part, face)
    }
  }

  #fieldOf(weights: FaceWeights, lag: SkinLag): SkinField {
    const field = skinFieldOf(weights)
    const { touches, tips } = handsOnHead(this.rig, headMatrix(this.rig, this.#bend.head))

    field.lag = lag
    field.pulls.push(...gripPulls(weights, tips))

    if (!isHolding(weights)) {
      field.touches = touches
    }

    return field
  }

  /** World place of a point of the face scan, with expression and pose in it. */
  facePlace(vertex: number): Vector3 {
    const place = new Vector3()
    const spot = this.#faceSpot(vertex)

    if (spot) {
      const { field, head } = this.#bend
      const isSkin = spot.mesh === this.#skinPart

      spot.mesh.getVertexPosition(spot.index, place)
      place.applyMatrix4(head.clone().invert())
      place.fromArray(warpPoint(vecOf(place), { field, isSkin })).applyMatrix4(head)
      spot.mesh.localToWorld(place)
    }

    return place
  }

  #faceSpot(vertex: number): FaceSpot | null {
    const known = this.#spots.get(vertex)

    if (known) {
      return known
    }

    for (const mesh of this.#faces) {
      const ids = mesh.geometry.getAttribute(SCAN_ID)
      const index = Array.from(ids.array).indexOf(vertex)

      if (index !== -1) {
        const spot = { mesh, index }

        this.#spots.set(vertex, spot)

        return spot
      }
    }

    return null
  }

  /** Makes the body fatter, thinner or stronger. The same build costs nothing the second time. */
  setBuild(build: BodyBuild | undefined): void {
    const { rig } = this

    if (build === rig.build) {
      return
    }

    rig.build = build
    this.#pose = null
    this.#body.shape(build)
  }

  /** The same pose object costs nothing the second time. */
  applyPose(pose: BodyPose): void {
    if (pose === this.#pose) {
      return
    }

    this.#pose = pose
    this.rig.solve(pose)
    this.#figure.position.y = floorRaise(pose, this.rig.build) + pose.lift
  }

  /** Solves a pose for an edit. The next frame draws the current pose again. */
  prepare(pose: BodyPose): Rig {
    this.rig.solve(pose)
    this.#pose = null

    return this.rig
  }

  dispose(): void {
    this.#body.shape(undefined)

    for (const materials of this.#materials) {
      materials.dispose()
    }
  }

  setFigureVisible(isVisible: boolean): void {
    this.#figure.visible = isVisible
  }
}
