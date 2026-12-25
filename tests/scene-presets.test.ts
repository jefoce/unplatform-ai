import fs from 'node:fs'
import path from 'node:path'

import { describe, expect, it } from 'vitest'

import { POSE_LIMBS, TRUNK_JOINTS } from '../src/core/scene/body-pose'
import { CAMERA_PRESETS } from '../src/core/scene/builtin-presets'
import { EXPRESSION_PRESETS } from '../src/core/scene/expression-presets'
import { FACE_SHAPES } from '../src/core/scene/face-shapes'
import { STANDING } from '../src/core/scene/pose-builder'
import { POSE_PRESETS } from '../src/core/scene/pose-presets'
import { ScenePresetFileSchema, ScenePresetSchema } from '../src/core/scene/scene-preset'

interface CharacterMesh {
  extras?: { targetNames?: string[] }
}

interface CharacterNode {
  name?: string
}

interface CharacterFile {
  meshes: CharacterMesh[]
  nodes: CharacterNode[]
  images?: unknown[]
}

function readCharacter(): CharacterFile {
  const file = fs.readFileSync(path.join(process.cwd(), 'public/scene/mannequin.glb'))

  return JSON.parse(file.subarray(20, 20 + file.readUInt32LE(12)).toString()) as CharacterFile
}

const BUILTIN = [...CAMERA_PRESETS, ...EXPRESSION_PRESETS, ...POSE_PRESETS]

describe('scene presets', () => {
  it('reads built-in presets with the schema user presets use', () => {
    const file = { format: 'unplatform-ai/scene-presets', presets: BUILTIN }

    const copy: unknown = JSON.parse(JSON.stringify(file))

    expect(ScenePresetFileSchema.parse(copy)).toEqual(file)
  })

  it('has no repeated id inside one kind', () => {
    const keys = BUILTIN.map((preset) => {
      return `${preset.type}:${preset.id}`
    })

    expect(new Set(keys).size).toBe(keys.length)
  })

  it.each([
    ['unknown face shape', { type: 'expression', weights: { grin: 1 } }],
    ['weight over 1', { type: 'expression', weights: { jawOpen: 2 } }],
    [
      'direction without length',
      {
        type: 'pose',
        pose: { ...STANDING, limbs: { ...STANDING.limbs, calf_l: [0, 0, 0] } },
      },
    ],
    ['body below the floor', { type: 'pose', pose: { ...STANDING, lift: -1 } }],
    [
      'unknown camera move',
      { type: 'camera', move: { kind: 'fly', amount: 1, ease: 'linear', shake: 0 } },
    ],
  ])('refuses an imported preset with %s', (_name, preset) => {
    expect(ScenePresetSchema.safeParse({ id: 'x', title: 'X', ...preset }).success).toBe(false)
  })
})

describe('mannequin file', () => {
  it('has the 52 face shapes, the pose bones and no images', () => {
    const character = readCharacter()

    const bones = character.nodes.map((node) => {
      return node.name
    })

    const face = character.meshes.find((mesh) => {
      return mesh.extras?.targetNames
    })

    expect(face?.extras?.targetNames?.toSorted()).toEqual(FACE_SHAPES.toSorted())
    expect(bones).toEqual(expect.arrayContaining([...POSE_LIMBS, ...TRUNK_JOINTS]))

    // The page CSP blocks fetch of blob URLs, which the loader uses for embedded images.
    expect(character.images).toBeUndefined()
  })
})
