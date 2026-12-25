import { DoubleSide, type Material, type Mesh, MeshDepthMaterial, RGBADepthPacking } from 'three'

import type { PeopleLook } from '@/core/scene/scene-looks'

import { looksOfPart, type PartLooks } from './character-look'
import { SkinMaterial } from './skin-material'
import { bendable } from './skin-shader'
import type { SkinUniforms } from './skin-uniforms'

/** Wet edge, shade and lashes sit on the lids and move with them. */
const ON_LIDS = ['wet', 'occlusion', 'lashes']

/** Shared by everything that never bends. */
export const DEPTH_MATERIAL = new MeshDepthMaterial({ side: DoubleSide })

/** three.js copies the notes of a material as JSON, which would copy all other looks too. */
function copyOf(material: Material): Material {
  const { userData } = material

  material.userData = {}

  const copy = material.clone()

  material.userData = userData
  copy.name = material.name
  copy.onBeforeCompile = material.onBeforeCompile
  copy.customProgramCacheKey = material.customProgramCacheKey

  return copy
}

/** One part of a person in every look, and how it looks in a depth picture. */
export class PartMaterials {
  readonly skin: SkinMaterial | null = null
  readonly #part: Mesh
  readonly #looks: PartLooks
  readonly #depth: Material = DEPTH_MATERIAL
  readonly #own: Material[] = []

  constructor(part: Mesh, uniforms: SkinUniforms | null) {
    const source = part.material as Material

    this.#part = part
    this.#looks = looksOfPart(source)

    if (!uniforms) {
      return
    }

    const isSkin = source instanceof SkinMaterial
    const bend = { uniforms, isSkin: isSkin || ON_LIDS.includes(source.name) }
    const shadow = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })

    if (source instanceof SkinMaterial) {
      const skin = bendable(source.copyFor(), bend)

      this.skin = skin
      this.#looks = { clay: skin, lines: skin, skin }
    } else {
      const clay = bendable(copyOf(this.#looks.clay), bend)

      this.#looks = {
        clay,
        lines: clay,
        skin: bendable(copyOf(this.#looks.skin), bend),
      }
    }

    this.#depth = bendable(new MeshDepthMaterial({ side: DoubleSide }), bend)
    part.customDepthMaterial = bendable(shadow, bend)
    this.#own.push(...Object.values(this.#looks), this.#depth, shadow)
  }

  wear(look: PeopleLook, isDepth: boolean): void {
    const material = isDepth ? this.#depth : this.#looks[look]

    this.#part.material = material
  }

  dispose(): void {
    for (const material of this.#own) {
      material.dispose()
    }
  }
}
