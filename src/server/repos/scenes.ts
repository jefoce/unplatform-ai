import 'server-only'

import { orderBy } from 'lodash-es'

import { type SceneRecord, SceneRecordSchema } from '@/core/schemas/scene-record'

import { removeOwnedFile, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { sceneRecordPath, SCENES_DIR } from '../paths'
import { jsonDirStore } from './json-dir-store'

const store = jsonDirStore<SceneRecord>({
  key: 'sceneIndex',
  dir: SCENES_DIR,
  fileOf: sceneRecordPath,
  schema: SceneRecordSchema,
})

/** Newest first. */
export async function listScenes(): Promise<SceneRecord[]> {
  return orderBy(await store.list(), ['updatedAt'], ['desc'])
}

/** Every scene, or an error when one cannot be read. For a step that deletes files no scene uses. */
export async function listAllScenes(): Promise<SceneRecord[]> {
  return store.listComplete()
}

export async function getScene(id: string): Promise<SceneRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.get(id)
}

export async function saveSceneRecord(record: SceneRecord): Promise<SceneRecord> {
  await writeJsonAtomic({ file: sceneRecordPath(record.id), data: record })
  await store.remember(record)

  return record
}

export async function removeSceneRecord(id: string): Promise<void> {
  await removeOwnedFile(sceneRecordPath(id))
  await store.forget(id)
}
