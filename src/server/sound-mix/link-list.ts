import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { difference, isNil, map } from 'lodash-es'

import { type UploadItem, UploadItemSchema } from '@/core/schemas/upload-item'

import { isIdLinkedUpload } from '../fs/upload-link-file'
import { UPLOADS_DIR } from '../paths'
import { listUploadRecords } from '../repos/upload-record'

/** Upload ids by the record they link to. */
export interface LinkList {
  byRecord: Map<string, string[]>

  /** False when nobody can tell what an upload links to, so it may be any record. */
  isComplete: boolean
}

/** A whole id up to its closing quote, so a cut off one does not count. */
const RECORD_ID = /"sourceRecordId":\s*"([0-9a-f-]{36})"/i

function isGone(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

async function recordFileIds(): Promise<string[]> {
  const names = await fs.readdir(UPLOADS_DIR).catch((error: unknown): string[] => {
    if (isGone(error)) {
      return []
    }

    throw error
  })

  return names.flatMap((name) => {
    const { name: id, ext } = path.parse(name)

    if (ext === '.json' && !id.includes('.')) {
      return [id]
    }

    return []
  })
}

/**
 * Record an unread upload links to. Null when it is gone, or when it can be read after all and
 * links to none. Everything else throws: a cut off file may have lost the record it named.
 */
async function namedRecord(id: string): Promise<string | null> {
  const file = path.join(UPLOADS_DIR, `${id}.json`)

  const text = await fs.readFile(file, 'utf8').catch((error: unknown) => {
    if (isGone(error)) {
      return null
    }

    throw error
  })

  if (isNil(text)) {
    return null
  }

  const recordId = RECORD_ID.exec(text)?.[1]

  if (!isNil(recordId)) {
    return recordId
  }

  UploadItemSchema.parse(JSON.parse(text))

  return null
}

function linkedRecord(upload: UploadItem): string | null {
  if (upload.kind !== 'video' || !isIdLinkedUpload(upload)) {
    return null
  }

  return upload.sourceRecordId ?? null
}

/**
 * Every link to a record. The index leaves out records it could not read, so those files are
 * looked at again here, and one that is only damaged still counts for the record it names.
 */
export async function listLinks(): Promise<LinkList> {
  const byRecord = new Map<string, string[]>()
  const uploads = await listUploadRecords()
  let isComplete = true

  const add = (recordId: string | null, id: string) => {
    if (!isNil(recordId)) {
      byRecord.set(recordId, [...(byRecord.get(recordId) ?? []), id])
    }
  }

  for (const upload of uploads) {
    add(linkedRecord(upload), upload.id)
  }

  for (const id of difference(await recordFileIds(), map(uploads, 'id'))) {
    try {
      add(await namedRecord(id), id)
    } catch {
      isComplete = false
    }
  }

  return { byRecord, isComplete }
}
