import { isNil } from 'lodash-es'
import {
  Color,
  DataTexture,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
  PMREMGenerator,
  ShaderChunk,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  type WebGLRenderer,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

import type { PeopleLook } from '@/core/scene/scene-looks'

import { addShapeNormals } from './face-normals'
import { CLAY_COLOR, SkinMaterial } from './skin-material'

const FOLDER = '/scene'

/** Parts that only make sense in a lit picture. Depth leaves them out. */
/** Too small for the shadow map. Their shade is stored in the file. */
const INNER_PARTS = ['teeth', 'gums', 'sclera']

const SOFT_PARTS = ['occlusion', 'wet', 'lashes']

interface LoadTextureParams {
  name: string
  isColor: boolean
  anisotropy: number
}

async function loadTexture(params: LoadTextureParams): Promise<Texture> {
  const { name, isColor, anisotropy } = params
  const texture = await new TextureLoader().loadAsync(`${FOLDER}/${name}.jpg`)

  texture.flipY = false
  texture.anisotropy = anisotropy

  if (isColor) {
    texture.colorSpace = SRGBColorSpace
  }

  return texture
}

/** A soft studio to reflect in eyes, teeth and lips. */
function studioLight(renderer: WebGLRenderer): Texture {
  const generator = new PMREMGenerator(renderer)
  const room = new RoomEnvironment()
  const { texture } = generator.fromScene(room, 0.04)

  room.dispose()
  generator.dispose()

  return texture
}

/** The same part in every look. */
export type PartLooks = Record<PeopleLook, Material>

/** Materials survive cloning by reference, unlike the user data of a mesh. */
const LOOKS_KEY = 'looks'

function looksOf(clay: Material, skin: Material): PartLooks {
  return { clay, lines: clay, skin }
}

/** All looks of the part that wears this material. */
export function looksOfPart(material: Material): PartLooks {
  return (material.userData[LOOKS_KEY] as PartLooks | undefined) ?? looksOf(material, material)
}

/** Teeth and gums get no light from behind the head, it would shine through the skull. */
function insideMouth<T extends Material>(material: T): T {
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_physical_pars_fragment>',
      ShaderChunk.lights_physical_pars_fragment.replace(
        'vec3 irradiance = dotNL * directLight.color;',
        'vec3 irradiance = smoothstep( -0.1, 0.5, dot( directLight.direction, geometryViewDir ) ) * dotNL * directLight.color;',
      ),
    )
  }

  material.customProgramCacheKey = () => {
    return 'scene-mouth'
  }

  return material
}

type Materials = Partial<Record<string, PartLooks>>

function blankTexture(): Texture {
  const texture = new DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)

  texture.needsUpdate = true

  return texture
}

/** Reflections of a wet surface. */
interface WetLook {
  envMap: Texture
  clearcoat: number
  clearcoatRoughness: number
}

function mouthLooks(wet: WetLook): Materials {
  return {
    teeth: looksOf(
      insideMouth(
        new MeshStandardMaterial({ color: 0xe4e4e4, vertexColors: true, roughness: 0.45 }),
      ),
      insideMouth(
        new MeshPhysicalMaterial({
          color: 0xe3d8c4,
          vertexColors: true,
          roughness: 0.3,
          envMapIntensity: 0.45,
          ...wet,
        }),
      ),
    ),
    gums: looksOf(
      insideMouth(
        new MeshStandardMaterial({ color: 0xb8b8b8, vertexColors: true, roughness: 0.6 }),
      ),
      insideMouth(
        new MeshPhysicalMaterial({
          color: 0xa8524e,
          vertexColors: true,
          roughness: 0.45,
          envMapIntensity: 0.4,
          ...wet,
        }),
      ),
    ),
  }
}

async function characterMaterials(renderer: WebGLRenderer): Promise<Materials> {
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())

  const load = (name: string, isColor: boolean): Promise<Texture> => {
    return loadTexture({ name, isColor, anisotropy })
  }

  const [color, lines, detail, wrinkles, eye, clayEye, lashes] = await Promise.all([
    load('skin-color', true),
    load('skin-lines', true),
    load('skin-detail', false),
    load('skin-wrinkles', false),
    load('eye', true),
    load('eye-clay', true),
    load('lashes', false),
  ])

  const envMap = studioLight(renderer)
  const wet = { envMap, clearcoat: 1, clearcoatRoughness: 0.03 }

  // One each: a material remembers the looks of its own part.
  const clay = (): Material => {
    return new MeshStandardMaterial({ color: CLAY_COLOR, roughness: 0.75 })
  }

  const skin = new SkinMaterial(
    { color, lines, detail, wrinkles, blank: blankTexture() },
    { bump: ShaderChunk.bumpmap_pars_fragment, lights: ShaderChunk.lights_physical_pars_fragment },
  )

  const hidden = new MeshBasicMaterial({ visible: false })

  const wetEdge = new MeshPhysicalMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    roughness: 0.05,
    envMapIntensity: 0.8,
    ...wet,
  })

  const shade = new MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })

  skin.envMap = envMap

  return {
    skin: looksOf(skin, skin),
    hands: looksOf(clay(), new MeshStandardMaterial({ color: 0xc99c86, roughness: 0.62 })),
    suit: looksOf(clay(), new MeshStandardMaterial({ color: 0x4a4f58, roughness: 0.85 })),
    sclera: looksOf(
      new MeshPhysicalMaterial({ map: clayEye, roughness: 0.4, envMapIntensity: 0.45, ...wet }),
      new MeshPhysicalMaterial({ map: eye, roughness: 0.35, envMapIntensity: 0.7, ...wet }),
    ),
    ...mouthLooks(wet),
    wet: looksOf(wetEdge, wetEdge),
    occlusion: looksOf(shade, shade),
    lashes: looksOf(
      hidden,
      new MeshStandardMaterial({
        color: new Color(0x17100c),
        roughness: 0.7,
        alphaMap: lashes,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: 2,
      }),
    ),
  }
}

/** Gives the parts of the character file their real materials. Runs once per page. */
export async function dressCharacter(root: Object3D, renderer: WebGLRenderer): Promise<void> {
  const materials = await characterMaterials(renderer)

  root.traverse((node) => {
    if (!(node instanceof Mesh)) {
      return
    }

    const { name } = node.material as Material
    const looks = materials[name]

    if (isNil(looks)) {
      return
    }

    for (const material of Object.values(looks)) {
      material.name = name
      material.userData[LOOKS_KEY] = looks
    }

    node.material = looks.clay
    node.userData.isSoft = SOFT_PARTS.includes(name)
    node.userData.isInner = INNER_PARTS.includes(name)

    if (name === 'skin') {
      addShapeNormals(node.geometry)
    }
  })
}
