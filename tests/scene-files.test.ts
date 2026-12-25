import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import sharp from 'sharp'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'

import { oldestSureLook, type SceneSettings } from '../src/core/scene/scene-settings'
import { toStill } from '../src/core/scene/still-shot'
import { documentOf, pictureOf, settingsOf } from './helpers/scene'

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

describe('files and cards', () => {
  it('keeps the first card of a shared file as its source', async () => {
    const { saveScene } = await import('../src/server/services/scenes')
    const { getUpload } = await import('../src/server/repos/uploads')
    const settings = settingsOf(documentOf('savanna'))
    const upload = await pictureOf(40, settings)
    const first = await saveScene({ id: null, title: null, uploadId: upload.id, settings })
    const second = await saveScene({ id: null, title: null, uploadId: upload.id, settings })

    expect(second.scene.id).not.toBe(first.scene.id)
    expect((await getUpload(upload.id))?.scene?.sceneId).toBe(first.scene.id)
  })

  it('refuses a file that belongs to other settings or has the wrong shape', async () => {
    const { saveScene } = await import('../src/server/services/scenes')
    const settings = settingsOf(documentOf('savanna'))
    const upload = await pictureOf(50, settings)
    const base = { id: null, title: null, uploadId: upload.id }
    const tall = { ...settings.document.format, aspect: '9:16' } as const

    await expect(
      saveScene({ ...base, settings: { ...settings, shot: { kind: 'clip' } } }),
    ).rejects.toMatchObject({ status: 400 })

    await expect(
      saveScene({
        ...base,
        settings: { ...settings, document: { ...settings.document, format: tall } },
      }),
    ).rejects.toMatchObject({ status: 400 })

    await saveScene({ ...base, settings })

    await expect(
      saveScene({ ...base, settings: { ...settings, output: 'depth' } }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('finds the file again when the card could not be written', async () => {
    const repo = await import('../src/server/repos/scenes')
    const { getUpload } = await import('../src/server/repos/uploads')
    const { findSceneRender, saveScene } = await import('../src/server/services/scenes')
    const settings = settingsOf(documentOf('street'))
    const upload = await pictureOf(60, settings)
    const save = { id: null, title: null, uploadId: upload.id, settings }
    const failure = vi.spyOn(repo, 'saveSceneRecord').mockRejectedValueOnce(new Error('disk full'))

    await expect(saveScene(save)).rejects.toThrow('disk full')
    failure.mockRestore()

    expect((await findSceneRender(settings))?.id).toBe(upload.id)

    // The card of the first try never existed, so the file belongs to the second.
    const saved = await saveScene(save)

    expect(saved.upload.id).toBe(upload.id)
    expect(saved.upload.scene?.sceneId).toBe(saved.scene.id)
    expect((await getUpload(upload.id))?.scene?.sceneId).toBe(saved.scene.id)
  })

  it('gives the file of a deleted card to the next card, without bringing the old one back', async () => {
    const { deleteScene, saveScene } = await import('../src/server/services/scenes')
    const { getScene } = await import('../src/server/repos/scenes')
    const settings = settingsOf(documentOf('street'))
    const upload = await pictureOf(61, settings)
    const save = { id: null, title: null, uploadId: upload.id, settings }
    const first = await saveScene(save)

    await deleteScene(first.scene.id)

    const second = await saveScene({ ...save, id: first.scene.id })

    expect(second.scene.id).not.toBe(first.scene.id)
    expect(second.upload.scene?.sceneId).toBe(second.scene.id)
    expect(await getScene(first.scene.id)).toBeNull()
  })
})

describe('files that do not belong', () => {
  it('refuses a file of another scene, also when both look the same', async () => {
    const { saveScene } = await import('../src/server/services/scenes')
    const one = settingsOf(documentOf('studio'))
    const two: SceneSettings = { ...one, shot: { kind: 'still', at: 0.3 } }
    const first = await pictureOf(62, one)
    const second = await pictureOf(62, two)

    expect(second.id).not.toBe(first.id)
    expect(second.sha256).toBe(first.sha256)
    expect((await pictureOf(62, one)).id).toBe(first.id)

    await expect(
      saveScene({ id: null, title: null, uploadId: first.id, settings: two }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('can save every file it finds again, however many scenes look the same', async () => {
    const { findSceneRender, saveScene } = await import('../src/server/services/scenes')

    const all = Array.from({ length: 22 }, (_, index): SceneSettings => {
      return { ...settingsOf(documentOf('forest')), shot: { kind: 'still', at: index / 100 } }
    })

    const save = async (settings: SceneSettings, uploadId: string) => {
      return saveScene({ id: null, title: null, uploadId, settings })
    }

    for (const settings of all) {
      await save(settings, (await pictureOf(64, settings)).id)
    }

    for (const settings of all) {
      const found = await findSceneRender(settings)
      const { upload } = await save(settings, found?.id ?? '')

      expect(upload.scene?.settings).toEqual(settings)
    }
  })

  it('refuses a file of the right size that was not drawn in 3D', async () => {
    const { createFileUpload } = await import('../src/server/uploads/uploads')
    const { saveScene } = await import('../src/server/services/scenes')
    const image = sharp({ create: { width: 1280, height: 720, channels: 3, background: '#a00' } })
    const bytes = await image.png().toBuffer()
    const photo = await createFileUpload({ bytes, originalName: 'Photo.png' })
    const settings = settingsOf(documentOf('savanna'))

    await expect(
      saveScene({ id: null, title: null, uploadId: photo.id, settings }),
    ).rejects.toMatchObject({ status: 400 })
  })

  it('passes over a file of the wrong size, so the next try makes a good one', async () => {
    const { storeSceneStill } = await import('../src/server/services/scene-renders')
    const { findSceneRender, saveScene, sceneHash } = await import('../src/server/services/scenes')
    const still = { kind: 'still', at: 0.9 } as const
    const settings: SceneSettings = { ...settingsOf(documentOf('street')), shot: still }
    const image = sharp({ create: { width: 128, height: 72, channels: 3, background: '#0a0' } })
    const bytes = await image.png().toBuffer()
    const small = await storeSceneStill({ bytes, title: 'Shot', hash: sceneHash(settings) })
    const save = { id: null, title: null, settings }

    await expect(saveScene({ ...save, uploadId: small.id })).rejects.toMatchObject({ status: 400 })
    expect(await findSceneRender(settings)).toBeNull()

    const good = await pictureOf(66, settings)

    expect((await findSceneRender(settings))?.id).toBe(good.id)
    await expect(saveScene({ ...save, uploadId: good.id })).resolves.toBeDefined()
  })

  it('refuses a clip of another length and does not find it either', async () => {
    const { updateUpload } = await import('../src/server/repos/upload-record')
    const { findSceneRender, saveScene } = await import('../src/server/services/scenes')
    const settings: SceneSettings = { ...settingsOf(documentOf('street')), shot: { kind: 'clip' } }
    const upload = await pictureOf(63, settings)

    const saveClip = async (durationSec: number) => {
      await updateUpload(upload.id, (item) => {
        return { ...item, kind: 'video', durationSec }
      })

      return saveScene({ id: null, title: null, uploadId: upload.id, settings })
    }

    await expect(saveClip(1)).rejects.toMatchObject({ status: 400 })
    expect(await findSceneRender(settings)).toBeNull()
    await expect(saveClip(5)).resolves.toMatchObject({ upload: { id: upload.id } })
    expect((await findSceneRender(settings))?.id).toBe(upload.id)
  })
})

describe('current file of a card', () => {
  it('knows when no file shows the card as it is now', async () => {
    const { requireSceneItem, saveScene } = await import('../src/server/services/scenes')
    const a = toStill(documentOf('studio'), 0)
    const b = toStill(documentOf('forest'), 0)
    const main = { kind: 'still', at: 0 } as const
    const frame = { kind: 'still', at: 0.7 } as const
    const settingsA: SceneSettings = { ...settingsOf(a), shot: main }
    const settingsB: SceneSettings = { ...settingsOf(b), shot: frame }
    const first = await pictureOf(70, settingsA)
    const second = await pictureOf(80, settingsB)

    const { scene } = await saveScene({
      id: null,
      title: null,
      uploadId: first.id,
      settings: settingsA,
    })

    expect((await requireSceneItem(scene.id)).currentUploadId).toBe(first.id)

    // The scene changed, but only a frame of the new version was saved.
    const changed = { id: scene.id, title: null, uploadId: second.id }

    await saveScene({ ...changed, settings: settingsB })
    expect((await requireSceneItem(scene.id)).currentUploadId).toBeNull()

    await saveScene({
      ...changed,
      uploadId: first.id,
      settings: settingsA,
    })

    expect((await requireSceneItem(scene.id)).currentUploadId).toBe(first.id)
  })

  it('still counts a file made with an older look', async () => {
    const { requireSceneItem, saveScene } = await import('../src/server/services/scenes')
    const settings = { ...settingsOf(toStill(documentOf('savanna'), 0)), look: 1 }
    const upload = await pictureOf(90, settings)
    const { scene } = await saveScene({ id: null, title: null, uploadId: upload.id, settings })

    expect((await requireSceneItem(scene.id)).currentUploadId).toBe(upload.id)
  })

  it('makes a clip with people again when it may lack their movement', async () => {
    const { requireSceneItem, saveScene } = await import('../src/server/services/scenes')
    const { updateUpload } = await import('../src/server/repos/upload-record')
    const document = documentOf('studio')

    const saveClip = async (look: number, scene: string | null) => {
      const settings: SceneSettings = {
        ...settingsOf(document),
        look,
        shot: { kind: 'clip' },
      }

      const upload = await pictureOf(look * 9, settings)

      await updateUpload(upload.id, (item) => {
        return { ...item, kind: 'video', durationSec: document.format.seconds }
      })

      const saved = await saveScene({ id: scene, title: null, uploadId: upload.id, settings })

      return { id: saved.scene.id, uploadId: upload.id }
    }

    const old = await saveClip(12, null)
    const before = await requireSceneItem(old.id)

    // Not sent by itself, but still on the card.
    expect(before.currentUploadId).toBeNull()
    expect(before.renders[0]?.uploadId).toBe(old.uploadId)

    const fresh = await saveClip(13, old.id)

    expect((await requireSceneItem(old.id)).currentUploadId).toBe(fresh.uploadId)
  })

  it('knows which scenes an older look surely shows', () => {
    const clip = documentOf('studio')
    const still = toStill(clip, 0)

    const people = clip.objects.map((object) => {
      return object.body ? { ...object, isHidden: true } : object
    })

    const looking = still.objects.map((object) => {
      return object.body ? { ...object, body: { ...object.body, lookAt: 'camera' } } : object
    })

    expect(oldestSureLook(clip)).toBe(13)
    expect(oldestSureLook({ ...still, objects: looking })).toBe(13)
    expect(oldestSureLook(still)).toBe(1)
    expect(oldestSureLook({ ...clip, objects: people })).toBe(1)
    expect(oldestSureLook(documentOf('savanna'))).toBe(1)
  })
})
