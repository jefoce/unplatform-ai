import 'server-only'

import { createHash, randomUUID } from 'node:crypto'

import { isNil, uniqBy } from 'lodash-es'

import type { SceneItem, SceneSaveResult } from '@/core/api/scenes'
import { CLIP_SIZES, SCENE_CLIP_FPS } from '@/core/scene/clip'
import {
  isDrawnWith,
  oldestSureLook,
  pictureText,
  SCENE_LOOK_VERSION,
  type SceneSettings,
  type SceneShot,
} from '@/core/scene/scene-settings'
import { nextTitle } from '@/core/scene/user-library'
import type { ScenePatch, SceneRecord, SceneRender, SceneSave } from '@/core/schemas/scene-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import { getScene, listScenes, removeSceneRecord, saveSceneRecord } from '../repos/scenes'
import { listUploadRecords, updateUpload } from '../repos/upload-record'
import { getUpload } from '../repos/uploads'
import { withLock } from '../sync/lock'

/** Older renders drop out of the card. Their files stay as uploads. */
const MAX_KEPT_RENDERS = 50

/** Names a render by what went into it, so equal settings find the same file. */
export function sceneHash(settings: SceneSettings): string {
  return createHash('sha256').update(pictureText(settings)).digest('hex')
}

async function usableUpload(id: string): Promise<UploadItem | null> {
  const upload = await getUpload(id)

  if (isNil(upload) || upload.missing === true) {
    return null
  }

  return upload
}

function isSameLength(upload: UploadItem, settings: SceneSettings): boolean {
  if (settings.shot.kind === 'still') {
    return true
  }

  const difference = (upload.durationSec ?? 0) - settings.document.format.seconds

  return Math.abs(difference) < 1 / SCENE_CLIP_FPS
}

interface RenderMatch {
  upload: UploadItem
  hash: string
  settings: SceneSettings
}

/** Whether a file was drawn with these settings and has the right kind, size and length. */
function isRenderOf(match: RenderMatch): boolean {
  const { upload, hash, settings } = match
  const kind = settings.shot.kind === 'clip' ? 'video' : 'image'
  const { width, height } = CLIP_SIZES[settings.document.format.aspect]
  const isSameSize = upload.width === width && upload.height === height

  return (
    isDrawnWith(upload, hash) &&
    upload.kind === kind &&
    isSameSize &&
    isSameLength(upload, settings)
  )
}

/**
 * The file these exact settings already made, also after its card changed or is gone.
 * It passes the same check as a save, so what is found here can always be saved.
 */
export async function findSceneRender(settings: SceneSettings): Promise<UploadItem | null> {
  const hash = sceneHash(settings)

  const files = (await listUploadRecords()).filter((upload) => {
    return isRenderOf({ upload, hash, settings })
  })

  for (const { id } of files) {
    const upload = await usableUpload(id)

    if (upload) {
      return upload
    }
  }

  return null
}

interface StampParams {
  upload: UploadItem
  sceneId: string
  hash: string
  settings: SceneSettings
}

/** Whether the card that made the file is still there. */
async function hasSource(upload: UploadItem): Promise<boolean> {
  const { scene } = upload

  return !isNil(scene?.settings) && !isNil(await getScene(scene.sceneId))
}

/**
 * Writes the settings into the upload, from where every generation copies them.
 * The first card that made a file stays its source: a second card with the same
 * settings must not rewrite where new runs point. When that card was deleted, or
 * was never written because its save failed, the card saved now takes its place.
 */
async function stampUpload(params: StampParams): Promise<UploadItem> {
  const { upload, sceneId, hash, settings } = params

  if (await hasSource(upload)) {
    return upload
  }

  const stamped = await updateUpload(upload.id, (item) => {
    return { ...item, scene: { sceneId, hash, settings } }
  })

  if (isNil(stamped)) {
    throw new HttpError(400, 'The rendered file is missing')
  }

  return { ...stamped, missing: false }
}

function renderOf(upload: UploadItem, hash: string): SceneRender {
  const kind = upload.kind === 'video' ? 'video' : 'image'

  return {
    hash,
    uploadId: upload.id,
    kind,
    width: upload.width ?? 0,
    height: upload.height ?? 0,
    createdAt: new Date().toISOString(),
  }
}

async function freshTitle(settings: SceneSettings): Promise<string> {
  const isStill = settings.document.format.mode === 'still'
  const word = isStill ? 'Shot' : 'Scene'

  return nextTitle(word, await listScenes())
}

async function newCard(settings: SceneSettings): Promise<SceneRecord> {
  const now = new Date().toISOString()

  return {
    id: randomUUID(),
    createdAt: now,
    updatedAt: now,
    title: await freshTitle(settings),
    favorite: false,
    document: settings.document,
    output: settings.output,
    renders: [],
  }
}

/** Adds a finished render to its card, or starts a new card. */
export async function saveScene(save: SceneSave): Promise<SceneSaveResult> {
  const { settings, uploadId } = save

  // One lock for all scenes, so two new cards never get the same name.
  return withLock('scenes', async () => {
    const upload = await usableUpload(uploadId)

    if (isNil(upload)) {
      throw new HttpError(400, 'The rendered file is missing')
    }

    const hash = sceneHash(settings)

    if (!isRenderOf({ upload, hash, settings })) {
      throw new HttpError(400, 'This file was not made with these 3D settings')
    }

    const card = (await getScene(save.id ?? '')) ?? (await newCard(settings))
    const renders = uniqBy([renderOf(upload, hash), ...card.renders], 'hash')

    // The file first: if the card then fails, the same save finds the file by its hash.
    const stamped = await stampUpload({ upload, sceneId: card.id, hash, settings })

    const scene = await saveSceneRecord({
      ...card,
      updatedAt: new Date().toISOString(),
      title: save.title ?? card.title,
      document: settings.document,
      output: settings.output,
      renders: renders.slice(0, MAX_KEPT_RENDERS),
    })

    return { scene, upload: stamped }
  })
}

function mainShot(scene: SceneRecord): SceneShot {
  if (scene.document.format.mode === 'still') {
    return { kind: 'still', at: 0 }
  }

  return { kind: 'clip' }
}

/** The file of the card as it is now. Files of an older look count when they surely show it. */
function currentRender(scene: SceneRecord): SceneRender | undefined {
  const { document, output, renders } = scene
  const shot = mainShot(scene)
  const oldest = oldestSureLook(document)

  for (let look = SCENE_LOOK_VERSION; look >= oldest; look -= 1) {
    const hash = sceneHash({ look, document, output, shot })

    const render = renders.find((item) => {
      return item.hash === hash
    })

    if (render) {
      return render
    }
  }

  return undefined
}

function sceneItem(scene: SceneRecord): SceneItem {
  return { ...scene, currentUploadId: currentRender(scene)?.uploadId ?? null }
}

/** Every card with the file that still shows it. */
export async function listSceneItems(): Promise<SceneItem[]> {
  return (await listScenes()).map(sceneItem)
}

export async function requireSceneItem(id: string): Promise<SceneItem> {
  const scene = await getScene(id)

  if (isNil(scene)) {
    throw new HttpError(404, 'This 3D scene no longer exists')
  }

  return sceneItem(scene)
}

export async function patchScene(id: string, patch: ScenePatch): Promise<SceneRecord> {
  return withLock('scenes', async () => {
    const current = await getScene(id)

    if (isNil(current)) {
      throw new HttpError(404, 'This 3D scene no longer exists')
    }

    return saveSceneRecord({ ...current, ...patch })
  })
}

/** A second card with the same scene and renders, to change without touching the first. */
export async function copyScene(id: string): Promise<SceneRecord> {
  return withLock('scenes', async () => {
    const current = await getScene(id)

    if (isNil(current)) {
      throw new HttpError(404, 'This 3D scene no longer exists')
    }

    const now = new Date().toISOString()

    return saveSceneRecord({
      ...current,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
      title: nextTitle(current.title.replace(/ \d+$/, ''), await listScenes()),
      favorite: false,
    })
  })
}

/** Removes the card. Its files stay, because generations may still use them. */
export async function deleteScene(id: string): Promise<void> {
  await withLock('scenes', async () => {
    if (isNil(await getScene(id))) {
      throw new HttpError(404, 'This 3D scene no longer exists')
    }

    await removeSceneRecord(id)
  })
}
