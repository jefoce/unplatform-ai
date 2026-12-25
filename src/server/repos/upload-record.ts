import 'server-only'

import path from 'node:path'

import { type UploadItem, UploadItemSchema } from '@/core/schemas/upload-item'

import { readJson, readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { UPLOADS_DIR } from '../paths'
import { withLock } from '../sync/lock'
import { jsonDirStore } from './json-dir-store'

const store = jsonDirStore<UploadItem>({
  key: 'uploadIndex',
  dir: UPLOADS_DIR,
  fileOf: jsonPath,
  schema: UploadItemSchema,
})

function jsonPath(id: string): string {
  return path.join(UPLOADS_DIR, `${id}.json`)
}

export async function listUploadRecords(): Promise<UploadItem[]> {
  return store.list()
}

/** Every upload record, or an error when one cannot be read. */
export async function listAllUploadRecords(): Promise<UploadItem[]> {
  return store.listComplete()
}

/** Upload ids linked to one source record or its versions. */
export async function uploadIdsForSourceRecord(recordId: string): Promise<string[]> {
  const records = await listUploadRecords()

  return records.flatMap((item) => {
    if (item.sourceRecordId !== recordId) {
      return []
    }

    return [item.id]
  })
}

export async function getUploadRecord(id: string): Promise<UploadItem | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.get(id)
}

export async function loadUploadRecord(id: string): Promise<UploadItem | null> {
  return readJson(jsonPath(id), UploadItemSchema)
}

/** Null only when the upload is gone. A record that can not be read throws. */
export async function loadUploadRecordStrict(id: string): Promise<UploadItem | null> {
  return readJsonStrict(jsonPath(id), UploadItemSchema)
}

/** Writes the upload record atomically and returns it unchanged. */
export async function saveUploadItem(item: UploadItem): Promise<UploadItem> {
  await writeJsonAtomic({ file: jsonPath(item.id), data: item })

  return rememberUpload(item)
}

export async function rememberUpload(item: UploadItem): Promise<UploadItem> {
  await store.remember(item)

  return item
}

export async function forgetUpload(id: string): Promise<void> {
  await store.forget(id)
}

/** Patches an upload under its lock. Null when it was removed meanwhile. */
export async function updateUpload(
  id: string,
  patch: (item: UploadItem) => UploadItem,
): Promise<UploadItem | null> {
  if (!isUuid(id)) {
    return null
  }

  return withLock(`upload:${id}`, async () => {
    const current = await loadUploadRecord(id)

    if (current) {
      return saveUploadItem(patch(current))
    }

    return null
  })
}
