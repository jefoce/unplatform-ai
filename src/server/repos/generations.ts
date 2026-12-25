import 'server-only'

import { isNil } from 'lodash-es'

import { type GenerationRecord, GenerationRecordSchema } from '@/core/schemas/generation-record'
import { isGenerationActiveStatus } from '@/core/types'

import { removeOwnedOrQueue } from '../fs/cleanup-queue'
import { readJsonStrict, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { downloadPaths, VIDEOS_DIR } from '../paths'
import { withLock } from '../sync/lock'
import { deleteEditStack } from './edit-stacks'
import { type JsonDirChange, jsonDirStore } from './json-dir-store'

const store = jsonDirStore<GenerationRecord>({
  key: 'generationIndex',
  dir: VIDEOS_DIR,
  fileOf: (id) => {
    return downloadPaths(id).json
  },
  schema: GenerationRecordSchema,
})

/**
 * Notifies on every generation index write.
 */
export function onGenerationChange(listener: (change: JsonDirChange) => void): () => void {
  return store.onChange(listener)
}

/**
 * Bumps on every generation index write.
 */
export function generationWriteCount(): number {
  return store.revision()
}

/**
 * Reads every record once, reloading when the videos directory changes.
 */
export async function listGenerations(): Promise<GenerationRecord[]> {
  return store.list()
}

/**
 * Every record, or an error when one cannot be read. For a step that deletes something
 * because no record uses it.
 */
export async function listAllGenerations(): Promise<GenerationRecord[]> {
  return store.listComplete()
}

/**
 * Records that become History cards. An edit of another video never does.
 */
export async function listVisibleGenerations(): Promise<GenerationRecord[]> {
  const records = await listGenerations()

  return records.filter((record) => {
    return isNil(record.attachedTo)
  })
}

/**
 * Edits that write into other videos, all of them or those of one source.
 */
export async function listAttachedGenerations(sourceId?: string): Promise<GenerationRecord[]> {
  const records = await listGenerations()

  return records.filter((record) => {
    if (isNil(record.attachedTo)) {
      return false
    }

    return isNil(sourceId) || record.attachedTo.recordId === sourceId
  })
}

export async function getGeneration(id: string): Promise<GenerationRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.get(id)
}

/**
 * Reads the record file itself, so a cached index cannot feed a locked patch.
 */
export async function loadGeneration(id: string): Promise<GenerationRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return store.read(id)
}

/**
 * Reads the record file for a step that costs money or replaces a result.
 * Null means the record is gone for sure. A file that is there but cannot be read throws.
 */
export async function loadGenerationStrict(id: string): Promise<GenerationRecord | null> {
  if (!isUuid(id)) {
    return null
  }

  return readJsonStrict(downloadPaths(id).json, GenerationRecordSchema)
}

export async function saveGeneration(record: GenerationRecord): Promise<GenerationRecord> {
  const saved: GenerationRecord = { ...record, updatedAt: new Date().toISOString() }

  await writeJsonAtomic({ file: downloadPaths(record.id).json, data: saved })
  await store.remember(saved)

  return saved
}

/** Removes only the generation's own json, video, preview and partial files. */
export async function deleteGenerationFiles(id: string): Promise<void> {
  if (!isUuid(id)) {
    return
  }

  const paths = downloadPaths(id)

  try {
    await Promise.all([
      removeOwnedOrQueue(paths.json),
      removeOwnedOrQueue(paths.video),
      removeOwnedOrQueue(paths.preview),
      removeOwnedOrQueue(paths.preview.replace(/\.webp$/, '.png')),
      removeOwnedOrQueue(paths.part),
    ])

    await deleteEditStack(id)
  } finally {
    await store.forget(id)
  }
}

/** Reads, patches and saves one record under its lock. */
export async function updateGeneration(
  id: string,
  patch: (record: GenerationRecord) => GenerationRecord | null,
): Promise<GenerationRecord | null> {
  return withLock(id, async () => {
    const current = await loadGeneration(id)

    if (isNil(current)) {
      return null
    }

    const next = patch(current)

    if (isNil(next)) {
      return null
    }

    return saveGeneration(next)
  })
}

/**
 * Patches one record under its lock, for a step that must not go on by mistake.
 * Unlike `updateGeneration` it throws when the record cannot be read.
 */
export async function updateGenerationStrict(
  id: string,
  patch: (record: GenerationRecord) => GenerationRecord,
): Promise<GenerationRecord | null> {
  return withLock(id, async () => {
    const current = await loadGenerationStrict(id)

    if (isNil(current)) {
      return null
    }

    return saveGeneration(patch(current))
  })
}

export async function listActiveGenerations(): Promise<GenerationRecord[]> {
  const records = await listGenerations()

  return records.filter((record) => {
    return isGenerationActiveStatus(record.status)
  })
}

export async function getActiveCount(): Promise<number> {
  const active = await listActiveGenerations()

  return active.length
}
