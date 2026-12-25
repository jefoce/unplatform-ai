import fs from 'node:fs'
import path from 'node:path'

import { isNil } from 'lodash-es'
import { Mesh } from 'three'
import type { GLTFLoader as GltfLoaderClass } from 'three/addons/loaders/GLTFLoader.js'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import { LOOK_AT_CAMERA } from '../src/core/scene/character-body'
import type { SceneOutput } from '../src/core/scene/clip'
import { flyAhead } from '../src/core/scene/object-edits'
import type { SceneDocument } from '../src/core/scene/scene-document'
import { BodyShapes } from '../src/features/scene/body-shapes'
import { SceneStage } from '../src/features/scene/scene-stage'
import { documentOf } from './helpers/scene'

/** What the drawn person looks like, taken when a frame is saved. */
interface Look {
  thigh: number[]
  head: number[]
  place: number[]
  eyes: number[]
}

interface LoaderModule {
  GLTFLoader: typeof GltfLoaderClass
}

const frames = vi.hoisted(() => {
  const saving = { onSave: (): void => {} }

  return {
    saving,
    save: () => {
      saving.onSave()

      return new Blob()
    },
  }
})

function readPublic(name: string): ArrayBuffer {
  const file = fs.readFileSync(path.join(process.cwd(), 'public', name))

  return file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength)
}

vi.mock('three', async (original) => {
  class FakeRenderer {
    domElement = { width: 0, height: 0 }
    shadowMap = { enabled: false }

    setPixelRatio = vi.fn()
    render = vi.fn()
    dispose = vi.fn()

    setSize(width: number, height: number): void {
      this.domElement = { width, height }
    }

    getContext() {
      return {
        isContextLost: () => {
          return false
        },
      }
    }
  }

  return { ...(await original<object>()), WebGLRenderer: FakeRenderer }
})

vi.mock('three/addons/loaders/GLTFLoader.js', async (original) => {
  const { GLTFLoader } = await original<LoaderModule>()

  class FileLoader extends GLTFLoader {
    override async loadAsync(url: string) {
      return this.parseAsync(readPublic(url), '')
    }
  }

  return { GLTFLoader: FileLoader }
})

vi.mock('../src/features/scene/character-look', async (original) => {
  return { ...(await original<object>()), dressCharacter: vi.fn() }
})

vi.mock('../src/features/scene/thumbnails', () => {
  return { Thumbnails: class {} }
})

vi.mock('../src/features/scene/canvas-frame', () => {
  return {
    canvasImage: frames.save,
    canvasJpeg: frames.save,
    nextTask: () => {
      return Promise.resolve()
    },
  }
})

const PERSON = 'mannequin-0'
const FRAMES = 40
const SIZE = { width: 1280, height: 720 }

let stage: SceneStage
let saved: Look[]

function lookNow(): Look {
  const character = stage.objects.character(PERSON)
  const node = stage.objects.node(PERSON)

  if (!character || !node) {
    throw new Error('No person')
  }

  const eyes: number[] = []

  character.root.traverse((part) => {
    if (part instanceof Mesh && !isNil(part.morphTargetDictionary)) {
      const mesh = part as Mesh

      for (const [name, index] of Object.entries(mesh.morphTargetDictionary ?? {})) {
        if (name.startsWith('eyeLook')) {
          eyes.push(mesh.morphTargetInfluences?.[index] ?? 0)
        }
      }
    }
  })

  return {
    thigh: character.rig.turned('thigh_l').toArray(),
    head: character.rig.turned('head').toArray(),
    place: node.position.toArray(),
    eyes,
  }
}

/** Somebody who jumps and keeps looking at the camera. */
function jumpScene(mode: 'clip' | 'still' = 'clip'): SceneDocument {
  const scene = documentOf('studio')

  return {
    ...scene,
    format: { ...scene.format, mode },
    objects: scene.objects.map((object) => {
      if (!object.body) {
        return object
      }

      const person = { ...object, body: { ...object.body, lookAt: LOOK_AT_CAMERA } }

      return flyAhead({ object: person, way: 'jump', clipSeconds: 5 }) ?? person
    }),
  }
}

async function clipOf(output: SceneOutput = 'grey', signal = new AbortController().signal) {
  saved = []

  await stage.renderFrames({
    setup: { document: jumpScene(), output },
    size: SIZE,
    frames: FRAMES,
    signal,
    onProgress: vi.fn(),
  })

  return saved
}

function stillOf(mode: 'clip' | 'still', at = 0.1): Look[] {
  saved = []
  stage.renderStill({ setup: { document: jumpScene(mode), output: 'grey' }, size: SIZE, at })

  return saved
}

/** The person as the pose tool shows them. */
function editorLook(): number[] {
  stage.objects.posingId = PERSON
  stage.setMoment(stage.momentAt(0.1))

  return lookNow().thigh
}

beforeEach(async () => {
  vi.spyOn(BodyShapes, 'load').mockImplementation((url) => {
    return Promise.resolve(new BodyShapes(readPublic(url)))
  })

  saved = []

  frames.saving.onSave = () => {
    saved.push(lookNow())
  }

  stage = await SceneStage.create({} as HTMLCanvasElement, 'scene/mannequin.glb')
})

describe('a saved picture or clip', () => {
  it('is the same whatever tab and person are open', async () => {
    const plain = { clip: await clipOf(), frame: stillOf('clip'), still: stillOf('still') }
    const plainDepth = [await clipOf('depth'), stage.shotCamera.near]

    stage.objects.posingId = PERSON

    expect(await clipOf()).toEqual(plain.clip)
    expect(stillOf('clip')).toEqual(plain.frame)
    expect(stillOf('still')).toEqual(plain.still)
    expect([await clipOf('depth'), stage.shotCamera.near]).toEqual(plainDepth)

    // The check means something: the person crouches, and the eyes are turned.
    expect(plain.clip[4]?.thigh).not.toEqual(plain.clip[0]?.thigh)
    expect(Math.max(...(plain.clip[4]?.eyes ?? []))).toBeGreaterThan(0.02)
  })

  it('is the same from a fresh hidden stage', async () => {
    stage.objects.posingId = PERSON

    const open = await clipOf()

    stage = await SceneStage.create({} as HTMLCanvasElement, 'scene/mannequin.glb')

    expect(await clipOf()).toEqual(open)
  })

  it('gives the pose back to the editor, also after a failure and a cancel', async () => {
    const saveClean = frames.saving.onSave

    await clipOf()

    const posed = editorLook()

    expect(posed).not.toEqual(saved[4]?.thigh)

    const abort = new AbortController()

    frames.saving.onSave = () => {
      abort.abort()
    }

    await expect(clipOf('grey', abort.signal)).rejects.toThrow(/abort/i)
    expect(editorLook()).toEqual(posed)

    frames.saving.onSave = () => {
      throw new Error('The graphics card was reset')
    }

    await expect(clipOf()).rejects.toThrow('reset')
    expect(editorLook()).toEqual(posed)

    expect(() => {
      return stillOf('clip')
    }).toThrow('reset')

    expect(editorLook()).toEqual(posed)
    frames.saving.onSave = saveClean
  })
})
