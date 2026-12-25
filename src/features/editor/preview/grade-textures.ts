import { isNil } from 'lodash-es'

import { GRADE_TABLE_SIDE } from '@/core/grade/grade-cube'

import type { Uniforms } from './gl-program'
import type { GradeTable } from './grade-tables'

/** Texture unit of the color table. The picture uses the first one. */
const GRADE_UNIT = 1
const TEXTURES_MAX = 16

/** Color tables on the graphics chip. */
export class GradeTextures {
  private readonly gl: WebGL2RenderingContext
  private readonly uniforms: Uniforms
  private readonly textures = new Map<string, WebGLTexture>()

  constructor(gl: WebGL2RenderingContext, uniforms: Uniforms) {
    this.gl = gl
    this.uniforms = uniforms
    uniforms.unit('uGradeTable', GRADE_UNIT)
  }

  /** Uses a table for the next picture. Without one an empty texture stays bound. */
  show(table: GradeTable | null): void {
    const { gl } = this
    const key = table?.key ?? ''
    const known = this.textures.get(key)
    const texture = known ?? gl.createTexture()

    this.uniforms.number('uHasGrade', Number(!isNil(table)))
    gl.activeTexture(gl.TEXTURE0 + GRADE_UNIT)
    gl.bindTexture(gl.TEXTURE_3D, texture)

    if (isNil(known)) {
      this.upload(table)
      this.textures.set(key, texture)
      this.dropOldest(key)
    }

    gl.activeTexture(gl.TEXTURE0)
  }

  private upload(table: GradeTable | null): void {
    const { gl } = this
    const isEmptyTable = isNil(table)
    const side = isEmptyTable ? 1 : GRADE_TABLE_SIDE
    const colors = table?.colors ?? new Float32Array(3)

    gl.texImage3D(
      ...([gl.TEXTURE_3D, 0, gl.RGB16F, side, side, side, 0] as const),
      ...([gl.RGB, gl.FLOAT, colors] as const),
    )

    for (const axis of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) {
      gl.texParameteri(gl.TEXTURE_3D, axis, gl.CLAMP_TO_EDGE)
    }

    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  }

  /** A drag makes many tables. The empty one and the newest stay. */
  private dropOldest(current: string): void {
    const [, oldest] = this.textures.keys()

    if (this.textures.size <= TEXTURES_MAX || isNil(oldest) || oldest === current) {
      return
    }

    this.gl.deleteTexture(this.textures.get(oldest) ?? null)
    this.textures.delete(oldest)
  }
}
