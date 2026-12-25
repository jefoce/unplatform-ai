import {
  BackSide,
  DoubleSide,
  type IUniform,
  MeshPhysicalMaterial,
  type Texture,
  Vector3,
} from 'three'

import type { PeopleLook } from '@/core/scene/scene-looks'
import type { FaceWeights } from '@/core/scene/scene-preset'

export interface SkinTextures {
  color: Texture

  /** The mesh of the scan as thin dark lines. */
  lines: Texture

  /** One white pixel, for plain clay. */
  blank: Texture

  /** Red is height, green is roughness, blue is how much light shines through. */
  detail: Texture

  /** Red is the forehead, green the frown and nose, blue the corners of the eyes. */
  wrinkles: Texture
}

const PORE_DEPTH = 0.0011

/** How far light bends around the form: red, green, blue. */
const SKIN_BLEED = [0.19, 0.08, 0.05] as const
const CLAY_BLEED = [0.06, 0.06, 0.06] as const

/** The grey people are made of. */
export const CLAY_COLOR = 0xb4b4b4

const WRINKLE_DEPTH = 0.0042

/** Light bends around skin, red the furthest. Applied to diffuse light only. */
const WRAPPED_LIGHT = /* glsl */ `
  float skinThin = texture2D( bumpMap, vBumpMapUv ).b;
  vec3 skinWrap = skinBleed * ( 1.0 + skinThin );
  float skinRaw = dot( geometryNormal, directLight.direction );
  vec3 skinLight = saturate( ( vec3( skinRaw ) + skinWrap ) / ( 1.0 + skinWrap ) );
  irradiance = skinLight * directLight.color;
`

const HEIGHT = /* glsl */ `
  uniform sampler2D wrinkleMap;
  uniform vec3 wrinklesRight;
  uniform vec3 wrinklesLeft;
  uniform vec3 skinBleed;

  float skinHeight( vec2 uv ) {
    float height = texture2D( bumpMap, uv ).x * bumpScale;

    if ( uv.x < 0.5 ) {
      vec3 lines = texture2D( wrinkleMap, vec2( uv.x * 2.0, uv.y ) ).rgb;
      vec3 strength = mix( wrinklesRight, wrinklesLeft, smoothstep( 0.235, 0.265, uv.x ) );

      height -= dot( lines, strength ) * ${WRINKLE_DEPTH};
    }

    return height;
  }

  vec2 dHdxy_fwd() {
    vec2 dSTdx = dFdx( vBumpMapUv );
    vec2 dSTdy = dFdy( vBumpMapUv );
    float here = skinHeight( vBumpMapUv );

    return vec2( skinHeight( vBumpMapUv + dSTdx ) - here, skinHeight( vBumpMapUv + dSTdy ) - here );
  }
`

/** Shadow inside the folds, so they also read in flat light. */
const FOLD_SHADE = /* glsl */ `
  if ( vBumpMapUv.x < 0.5 ) {
    vec3 lines = texture2D( wrinkleMap, vec2( vBumpMapUv.x * 2.0, vBumpMapUv.y ) ).rgb;
    vec3 strength = mix( wrinklesRight, wrinklesLeft, smoothstep( 0.235, 0.265, vBumpMapUv.x ) );

    diffuseColor.rgb *= 1.0 - vec3( 0.34 ) * min( 1.0, dot( lines, strength ) );
  }
`

/** The inside of the head is dark, so an open mouth never shows what is behind the person. */
const DARK_INSIDE = /* glsl */ `
  if ( ! gl_FrontFacing ) {
    gl_FragColor.rgb = vec3( 0.012 );
  }
`

/** Swaps the bump function of three.js for one that adds the wrinkles. */
function withWrinkles(chunk: string): string {
  const start = chunk.indexOf('vec2 dHdxy_fwd()')
  const end = chunk.indexOf('vec3 perturbNormalArb')

  return `${chunk.slice(0, start)}${HEIGHT}\n${chunk.slice(end)}`
}

function strongest(...weights: (number | undefined)[]): number {
  return Math.max(
    ...weights.map((weight) => {
      return weight ?? 0
    }),
  )
}

/** Skin with pores, soft light and wrinkles that follow the muscles. */
export class SkinMaterial extends MeshPhysicalMaterial {
  readonly #textures: SkinTextures
  readonly #chunks: SkinChunks
  readonly #right = new Vector3()
  readonly #left = new Vector3()
  readonly #bleed = new Vector3()

  constructor(textures: SkinTextures, chunks: SkinChunks) {
    super({
      map: textures.color,
      bumpMap: textures.detail,
      bumpScale: PORE_DEPTH,
      roughnessMap: textures.detail,
      roughness: 1,
      specularIntensity: 0.75,
      envMapIntensity: 0.35,
      side: DoubleSide,
      shadowSide: BackSide,
    })

    this.#textures = textures
    this.#chunks = chunks

    const uniforms: Record<string, IUniform> = {
      wrinkleMap: { value: textures.wrinkles },
      wrinklesRight: { value: this.#right },
      wrinklesLeft: { value: this.#left },
      skinBleed: { value: this.#bleed },
    }

    this.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)

      shader.fragmentShader = shader.fragmentShader
        .replace('#include <bumpmap_pars_fragment>', withWrinkles(chunks.bump))
        .replace(
          '#include <lights_physical_pars_fragment>',
          chunks.lights.replace(
            '// Light reflected by the specular interface',
            `${WRAPPED_LIGHT}\n// Light reflected by the specular interface`,
          ),
        )
        .replace('#include <map_fragment>', `#include <map_fragment>\n${FOLD_SHADE}`)
        .replace('#include <opaque_fragment>', `#include <opaque_fragment>\n${DARK_INSIDE}`)
    }

    this.setLook('clay')

    this.customProgramCacheKey = () => {
      return 'scene-skin'
    }
  }

  /** Clay keeps the folds but drops pores, color and the light shining through. */
  setLook(look: PeopleLook): void {
    const isSkin = look === 'skin'

    const maps = {
      clay: this.#textures.blank,
      lines: this.#textures.lines,
      skin: this.#textures.color,
    }

    const tone = isSkin ? 0xffffff : CLAY_COLOR
    const bleed = isSkin ? SKIN_BLEED : CLAY_BLEED
    const pores = isSkin ? PORE_DEPTH : 0
    const gloss = isSkin ? 0.75 : 0.35

    // Clay takes only the lights of the scene, so the face matches the body.
    const studio = isSkin ? 0.35 : 0

    this.map = maps[look]
    this.color.set(tone)
    this.bumpScale = pores
    this.specularIntensity = gloss
    this.envMapIntensity = studio
    this.#bleed.fromArray(bleed)
  }

  /** The same skin with its own wrinkles. */
  copyFor(): SkinMaterial {
    const copy = new SkinMaterial(this.#textures, this.#chunks)

    copy.envMap = this.envMap
    copy.name = this.name

    return copy
  }

  /** Contracted muscles fold the skin above them. */
  setMuscles(face: FaceWeights): void {
    this.#right.set(
      strongest(face.browInnerUp, face.browOuterUpRight),
      strongest(face.browDownRight, face.noseSneerRight),
      strongest(face.eyeSquintRight, face.cheekSquintRight, (face.mouthSmileRight ?? 0) * 0.55),
    )

    this.#left.set(
      strongest(face.browInnerUp, face.browOuterUpLeft),
      strongest(face.browDownLeft, face.noseSneerLeft),
      strongest(face.eyeSquintLeft, face.cheekSquintLeft, (face.mouthSmileLeft ?? 0) * 0.55),
    )
  }
}

/** Shader source of three.js that the skin extends. */
export interface SkinChunks {
  bump: string
  lights: string
}
