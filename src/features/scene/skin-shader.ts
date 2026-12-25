import type { Material } from 'three'

import { MOVE, MOVE_WITH_NORMAL, WARP_FUNCTIONS } from './skin-glsl'
import type { SkinUniforms } from './skin-uniforms'

const PLACE = `#include <begin_vertex>
#include <morphtarget_vertex>
#include <skinning_vertex>`

/** Adds the deformation to a material of the head. Hard parts are not pulled by hands. */
export function bendable<T extends Material>(material: T, params: BendParams): T {
  const { uniforms, isSkin } = params
  const compile = material.onBeforeCompile.bind(material)
  const key = material.customProgramCacheKey.call(material)
  const define = isSkin ? '#define WARP_SKIN\n' : ''

  material.onBeforeCompile = (shader, renderer) => {
    compile(shader, renderer)
    Object.assign(shader.uniforms, uniforms.values)

    const hasNormals = shader.vertexShader.includes('#include <normal_vertex>')
    let source = shader.vertexShader

    if (hasNormals) {
      source = source
        .replace('#include <begin_vertex>', '')
        .replace('#include <morphtarget_vertex>', '')
        .replace('#include <skinning_vertex>', '')
        .replace(
          '#include <defaultnormal_vertex>',
          `${PLACE}\n${MOVE_WITH_NORMAL}\n#include <defaultnormal_vertex>`,
        )
    } else {
      source = source.replace('#include <skinning_vertex>', `#include <skinning_vertex>\n${MOVE}`)
    }

    shader.vertexShader = source.replace('void main()', `${define}${WARP_FUNCTIONS}\nvoid main()`)
  }

  material.customProgramCacheKey = () => {
    return `${key}-bend-${String(isSkin)}`
  }

  return material
}

interface BendParams {
  uniforms: SkinUniforms
  isSkin: boolean
}
