import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import {
  type ImageOutput,
  type ImageRecord,
  ImageRecordSchema,
  isAttachedImage,
  isImageActive,
} from '@/core/schemas/image-record'

import { removeOwnedOrQueue } from '../fs/cleanup-queue'
import { readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { removeMaskPng } from '../mask-files'
import { imageRecordPath, IMAGES_DIR } from '../paths'
import { deleteEditStack } from './edit-stacks'
import { type JsonDirChange, jsonDirStore } from './json-dir-store'

const store = jsonDirStore<ImageRecord>({
  key: 'imageIndex',
  dir: IMAGES_DIR,
  fileOf: imageRecordPath,
  schema: ImageRecordSchema,
})

/** Notifies on every image index write. */
export function onImageChange(listener: (change: JsonDirChange) => void): () => void {
  return store.onChange(listener)
}

export async function listImages(): Promise<ImageRecord[]> {
  return store.list()
}

/**
 * History cards. An attached mask run shows while it runs or after it fails.
 */
export async function listVisibleImages(): Promise<ImageRecord[]> {
  const records = await listImages()

  return records.filter((record) => {
    if (!isAttachedImage(record)) {
      return true
    }

    return isImageActive(record) || record.status === 'failed'
  })
}

/**
 * Every record, or an error when one cannot be read. For a step that deletes something
 * because no record uses it.
 */
export async function listAllImages(): Promise<ImageRecord[]> {
  return store.listComplete()
}

export async function getImage(id: string): Promise<ImageRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.get(id)
}

/**
 * Reads the record file itself, so a cached index cannot feed a locked patch.
 */
export async function loadImage(id: string): Promise<ImageRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.read(id)
}

/**
 * Reads the record file for a step that writes or deletes because of the answer.
 * Null means the record is gone for sure. A file that is there but cannot be read throws.
 */
export async function loadImageStrict(id: string): Promise<ImageRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return readJsonStrict(imageRecordPath(id), ImageRecordSchema)
}

export async function saveImage(record: ImageRecord): Promise<ImageRecord> {
  const saved: ImageRecord = { ...record, updatedAt: new Date().toISOString() }

  await writeJsonAtomic({ file: imageRecordPath(record.id), data: saved })
  await store.remember(saved)

  return saved
}

/** Absolute path of a saved output, or null for a failed one. */
export function imageOutputFile(output: ImageOutput): string | null {
  if (output.status !== 'saved') {
    return null
  }

  return path.join(IMAGES_DIR, path.basename(output.file))
}

export async function removeImageOutputFile(output: ImageOutput): Promise<void> {
  const file = imageOutputFile(output)

  if (isNil(file)) {
    return
  }

  await removeOwnedOrQueue(file)
}

/** Removes the record json and every output file, then forgets the index entry. */
export async function deleteImageFiles(id: string): Promise<void> {
  if (!isUuid(id)) {
    return
  }

  const record = await store.get(id)

  const files = (record?.outputs ?? []).map(imageOutputFile).filter((file): file is string => {
    return !isNil(file)
  })

  const maskIds = (record?.input.maskMode?.regions ?? [])
    .map((region) => {
      return region.maskId
    })
    .filter(isUuid)

  try {
    await removeOwnedOrQueue(imageRecordPath(id))
    await Promise.all(files.map(removeOwnedOrQueue))
    await deleteEditStack(id)
    await Promise.all(maskIds.map(removeMaskPng))
  } finally {
    await store.forget(id)
  }
}
