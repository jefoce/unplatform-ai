import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { range } from 'lodash-es'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import type { Vec3 } from '../src/core/scene/camera-moves'
import { LOOK_AT_CAMERA } from '../src/core/scene/character-body'
import { flyAhead } from '../src/core/scene/object-edits'
import { type ClipMoment, clipMoment, transformAt } from '../src/core/scene/object-motion'
import { posePreset } from '../src/core/scene/pose-presets'
import { type SceneDocument, SceneDocumentSchema } from '../src/core/scene/scene-document'
import type { SceneObject } from '../src/core/scene/scene-object'
import { canonicalText } from '../src/core/scene/scene-settings'
import { toStill } from '../src/core/scene/still-shot'
import { wavFile } from '../src/core/scene/wav-file'
import type { SceneRender } from '../src/core/schemas/scene-record'
import type { UploadItem } from '../src/core/schemas/upload-item'
import { documentOf, pictureOf, settingsOf } from './helpers/scene'
import { storedRecord } from './helpers/stored-record'

let root = ''

beforeAll(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'scene-records-'))
  vi.stubEnv('STORAGE_ROOT', root)
  vi.resetModules()

  const { ensureDirs } = await import('../src/server/paths')

  await ensureDirs()
})

afterAll(async () => {
  vi.unstubAllEnvs()
  await fs.rm(root, { recursive: true, force: true })
})

describe('scene settings', () => {
  it('names the same picture the same, whatever the key order or rounding noise', () => {
    const a = { x: 0.1 + 0.2, y: [1, -0], skipped: undefined }
    const b = { y: [1, 0], x: 0.3 }

    expect(canonicalText(a)).toBe(canonicalText(b))
    expect(canonicalText(a)).not.toBe(canonicalText({ ...b, x: 0.301 }))
  })
})

describe('one shot', () => {
  it('freezes objects, people and the camera of a moment', () => {
    const clip = documentOf('street')
    const still = toStill(clip, 0.5)
    const moment: ClipMoment = { at: 0.5, seconds: 2.5, clipSeconds: 5 }

    expect(SceneDocumentSchema.safeParse(still).success).toBe(true)
    expect(still.format.mode).toBe('still')
    expect(still.move.kind).toBe('static')

    for (const [index, object] of still.objects.entries()) {
      const source = clip.objects[index]

      expect(object.keys).toHaveLength(1)
      expect(source && transformAt(source, moment).position).toEqual(object.keys[0]?.position)
    }

    // Halfway through a 0.6 m push the camera is 0.3 m closer.
    expect(clip.framing.distance - still.framing.distance).toBeCloseTo(0.3, 1)
  })
})

/** Clips where a person or a thing flies, from the ground or right below the top of a scene. */
function flyingClips(height: number): SceneDocument[] {
  const scene = documentOf('studio')
  const [person] = scene.objects
  const ball = scene.objects.at(-1)

  if (!person?.body || !ball) {
    throw new Error('A person and a thing are needed')
  }

  const poseKeys = [
    { at: 0, pose: posePreset('lie-back').pose },
    { at: 1, pose: posePreset('cheer').pose },
  ]

  const rising = { ...person, body: { ...person.body, poseKeys, lookAt: LOOK_AT_CAMERA } }

  const flights = [
    { object: person, way: 'jump' },
    { object: rising, way: 'jump' },
    { object: ball, way: 'throw' },
    { object: ball, way: 'drop' },
  ] as const

  return flights.map(({ object, way }) => {
    const keys = object.keys.map((key) => {
      return { ...key, position: [0, height, 0] as Vec3 }
    })

    const raised: SceneObject = { ...object, keys }
    const moving = flyAhead({ object: raised, way, clipSeconds: 5 }) ?? raised

    return { ...scene, objects: [moving], followId: moving.id, aimId: moving.id }
  })
}

describe('one shot of anything that flies', () => {
  const moments = range(0, 1.001, 0.02)

  it('can always be saved', () => {
    for (const clip of [...flyingClips(0), ...flyingClips(499)]) {
      for (const at of moments) {
        expect(SceneDocumentSchema.safeParse(toStill(clip, at)).error).toBeUndefined()
      }
    }
  })

  it('leaves places inside the scene exactly as they were', () => {
    for (const clip of flyingClips(0).slice(2)) {
      const [ball] = clip.objects

      for (const at of moments) {
        const place = ball && transformAt(ball, clipMoment(at, 5)).position

        expect(toStill(clip, at).objects[0]?.keys[0]?.position).toEqual(place)
      }
    }
  })
})

describe('3D history', () => {
  it('keeps every render of a card and finds each by its exact settings', async () => {
    const { findSceneRender, saveScene } = await import('../src/server/services/scenes')
    const first = settingsOf(documentOf('studio'))
    const second = settingsOf(documentOf('forest'))
    const a = await pictureOf(10, first)
    const b = await pictureOf(20, second)

    const made = await saveScene({ id: null, title: null, uploadId: a.id, settings: first })
    const { id } = made.scene
    const changed = await saveScene({ id, title: null, uploadId: b.id, settings: second })

    expect(made.scene.title).toBe('Scene 1')
    expect(changed.scene.id).toBe(id)
    expect(changed.scene.renders).toHaveLength(2)
    expect((await findSceneRender(first))?.id).toBe(a.id)
    expect((await findSceneRender(second))?.id).toBe(b.id)
    expect(await findSceneRender({ ...first, output: 'depth' })).toBeNull()
  })

  it('writes full settings into the file, the generation copy, but not into lists', async () => {
    const { listScenes } = await import('../src/server/repos/scenes')
    const { getUpload } = await import('../src/server/repos/uploads')
    const { uploadsSnapshot } = await import('../src/server/services/upload-snapshot')
    const { lightRecords } = await import('../src/server/services/light-records')
    const [scene] = await listScenes()
    const render = scene?.renders[0] as SceneRender
    const upload = (await getUpload(render.uploadId)) as UploadItem
    const inputsSnapshot = uploadsSnapshot([upload])
    const [kept] = Object.values(inputsSnapshot)
    const [light] = lightRecords([{ inputsSnapshot }])
    const settings = settingsOf(documentOf('forest'))

    expect(kept?.scene).toMatchObject({ hash: render.hash, settings })

    expect(Object.values(light?.inputsSnapshot ?? {})[0]?.scene).toEqual({
      sceneId: scene?.id,
      hash: render.hash,
      settings: undefined,
    })
  })

  it('still finds a render by hash after its card is deleted', async () => {
    const { listScenes } = await import('../src/server/repos/scenes')
    const { deleteScene, findSceneRender } = await import('../src/server/services/scenes')

    for (const scene of await listScenes()) {
      await deleteScene(scene.id)
    }

    expect(await listScenes()).toEqual([])
    expect(await findSceneRender(settingsOf(documentOf('forest')))).not.toBeNull()
  })

  it('forgets a render whose file was deleted, and starts a new card for it', async () => {
    const { deleteUploadFiles } = await import('../src/server/repos/uploads')
    const { findSceneRender, saveScene } = await import('../src/server/services/scenes')
    const settings = settingsOf(documentOf('forest'))
    const old = await findSceneRender(settings)

    await deleteUploadFiles({ id: old?.id ?? '', ext: old?.ext ?? '' })
    expect(await findSceneRender(settings)).toBeNull()

    const upload = await pictureOf(30, settings)
    const gone = crypto.randomUUID()
    const { scene } = await saveScene({ id: gone, title: null, uploadId: upload.id, settings })

    expect(scene.id).not.toBe(gone)
    expect((await findSceneRender(settings))?.id).toBe(upload.id)
  })

  it('copies a card without touching the first', async () => {
    const { listScenes } = await import('../src/server/repos/scenes')
    const { copyScene, patchScene } = await import('../src/server/services/scenes')
    const [first] = await listScenes()
    const copy = await copyScene(first?.id ?? '')

    await patchScene(copy.id, { title: 'Changed', favorite: true })

    const again = (await listScenes()).find((scene) => {
      return scene.id === first?.id
    })

    expect(copy.renders).toEqual(first?.renders)
    expect(again).toEqual(first)
  })
})

async function voiceFile(): Promise<string> {
  const { saveFileUpload } = await import('../src/server/repos/uploads')
  const bytes = new Uint8Array(wavFile([new Float32Array(100)], 8000))

  const { id } = await saveFileUpload({
    bytes,
    originalName: 'voice.wav',
    sha256: 'a'.repeat(64),
  })

  return id
}

describe('voice files of a scene', () => {
  const START = { start: 0, from: 0, length: 1, seconds: 1, strength: 1, frames: '' }

  function speaking(audioId: string, isHidden: boolean): SceneDocument {
    const document = documentOf('studio')

    return {
      ...document,
      isMuted: true,
      objects: document.objects.map((object) => {
        if (!object.body) {
          return object
        }

        const speech = { ...START, audioId, title: 'voice', mime: 'audio/wav' }

        return { ...object, isHidden, body: { ...object.body, speech } }
      }),
    }
  }

  it('stay while a scene, a clip or a run needs them, and go after the last one', async () => {
    const { getUpload, deleteUploadFiles } = await import('../src/server/repos/uploads')
    const { forgetUpload } = await import('../src/server/repos/upload-record')
    const { removeSceneRecord } = await import('../src/server/repos/scenes')
    const { saveScene } = await import('../src/server/services/scenes')

    const { saveGeneration, deleteGenerationFiles } =
      await import('../src/server/repos/generations')

    const { uploadsSnapshot } = await import('../src/server/services/upload-snapshot')
    const { removeUnreferencedUploads } = await import('../src/server/uploads/upload-cleanup')

    const id = await voiceFile()
    const settings = settingsOf(speaking(id, true))
    const picture = await pictureOf(40, settings)

    const { scene, upload } = await saveScene({
      id: null,
      title: null,
      settings,
      uploadId: picture.id,
    })

    const run = storedRecord(randomUUID(), { inputsSnapshot: uploadsSnapshot([upload]) })

    await saveGeneration(run)
    await removeUnreferencedUploads([id])
    expect(await getUpload(id)).not.toBeNull()

    await removeSceneRecord(scene.id)
    await removeUnreferencedUploads([id])
    expect(await getUpload(id)).not.toBeNull()

    await deleteUploadFiles({ id: upload.id, ext: upload.ext })
    await forgetUpload(upload.id)
    await removeUnreferencedUploads([id])
    expect(await getUpload(id)).not.toBeNull()

    await deleteGenerationFiles(run.id)
    await removeUnreferencedUploads([id])
    expect(await getUpload(id)).toBeNull()
  })
})
