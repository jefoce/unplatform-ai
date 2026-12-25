import { type IUniform, Matrix4, Vector3, Vector4 } from 'three'

import {
  MAX_LUMPS,
  MAX_PULLS,
  MAX_TOUCHES,
  type SkinField,
  skinFieldOf,
} from '@/core/scene/skin-field'

type Uniforms = Record<string, IUniform>

function vectors<T>(count: number, make: () => T): T[] {
  return Array.from({ length: count }, make)
}

function newVector3(): Vector3 {
  return new Vector3()
}

function newVector4(): Vector4 {
  return new Vector4()
}

function isAnythingBent(field: SkinField): boolean {
  const { rubber, lag, lumps, pulls, touches } = field
  const isLate = Math.hypot(...lag.turn) > 0.0005 || Math.abs(lag.drop) > 0.00005

  return isLate || rubber > 0.0005 || lumps.length + pulls.length + touches.length > 0
}

/** The shader values of one head. All its parts share them. */
export class SkinUniforms {
  readonly head = new Matrix4()
  readonly #back = new Matrix4()
  readonly #size = new Vector4(1, 1, 0, 0)

  /** Swirl, rubber, softness, and whether anything is bent at all. */
  readonly #extra = new Vector4()
  readonly #lag = new Vector4()
  readonly #counts = new Vector3()
  readonly #lumps = vectors(MAX_LUMPS, newVector4)

  readonly #lumpMoves = vectors(MAX_LUMPS, newVector4)

  readonly #pulls = vectors(MAX_PULLS, newVector3)

  readonly #pairs = new Vector4()
  readonly #pullsBy = vectors(MAX_PULLS, newVector4)

  readonly #looks = new Vector4()
  readonly #touches = vectors(MAX_TOUCHES, newVector4)

  readonly values: Uniforms = {
    warpHead: { value: this.head },
    warpHeadBack: { value: this.#back },
    warpSize: { value: this.#size },
    warpExtra: { value: this.#extra },
    warpLag: { value: this.#lag },
    warpCounts: { value: this.#counts },
    warpLumps: { value: this.#lumps },
    warpLumpMoves: { value: this.#lumpMoves },
    warpPulls: { value: this.#pulls },
    warpPullsBy: { value: this.#pullsBy },
    warpPairs: { value: this.#pairs },
    warpLooks: { value: this.#looks },
    warpTouches: { value: this.#touches },
  }

  field: SkinField = skinFieldOf({})

  /** `head` has to be up to date. */
  set(field: SkinField): void {
    const { wide, tall, cone, alien, swirl, rubber, lag, lumps, pulls, touches } = field
    const pullCount = Math.min(MAX_PULLS, pulls.length)
    const touchCount = Math.min(MAX_TOUCHES, touches.length)

    this.field = field
    this.#back.copy(this.head).invert()
    this.#size.set(wide, tall, cone, alien)
    this.#extra.set(swirl, rubber, lag.softness, Number(isAnythingBent(field)))
    this.#lag.set(...lag.turn, lag.drop)
    this.#pairs.set(field.lids.left, field.lids.right, field.ears.left, field.ears.right)
    this.#looks.set(...field.eyes.left, ...field.eyes.right)
    this.#counts.set(lumps.length, pullCount, touchCount)

    for (const [index, lump] of lumps.entries()) {
      this.#lumps[index]?.set(...lump.center, lump.radius)
      this.#lumpMoves[index]?.set(...lump.move, lump.grow)
    }

    for (const [index, pull] of pulls.slice(0, pullCount).entries()) {
      this.#pulls[index]?.set(...pull.from)
      this.#pullsBy[index]?.set(...pull.by, pull.base)
    }

    for (const [index, touch] of touches.slice(0, touchCount).entries()) {
      this.#touches[index]?.set(...touch.center, touch.radius)
    }
  }
}
