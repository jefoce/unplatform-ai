import 'server-only'

import type { Stats } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { UploadItem } from '@/core/schemas/upload-item'

import { UploadError } from '../errors'
import { retryOnWindowsLock } from '../fs/atomic-file'
import { isUuid } from '../fs/media-ref'
import { resolveLinkedUploadFile } from '../fs/upload-link-file'
import { tempSuffix, uploadPaths } from '../paths'
import { loadUploadRecord, saveUploadItem } from '../repos/upload-record'
import { uploadExists } from '../repos/uploads'
import { withLock } from '../sync/lock'

async function statFile(file: string): Promise<Stats | null> {
  return fs.stat(file).catch(() => {
    return null
  })
}

async function unlinkMedia(file: string): Promise<void> {
  await fs.unlink(file).catch((error: unknown) => {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
      throw error
    }
  })
}

/**
 * Copies a record-linked upload into a standalone file under the same upload id.
 * The copy outlives the source record and keeps draft references intact.
 */
export async function pinLinkedUpload(id: string): Promise<UploadItem | null> {
  if (!isUuid(id)) {
    return null
  }

  return withLock(`upload:${id}`, async () => {
    const current = await loadUploadRecord(id)

    if (isNil(current)) {
      return null
    }

    if (current.source !== 'link' || !isNonEmptyString(current.sourceRecordId)) {
      return { ...current, missing: !(await uploadExists(current)) }
    }

    const source = await resolveLinkedUploadFile(current)

    if (isNil(source)) {
      throw new UploadError(404, 'Linked file not found')
    }

    const stats = await statFile(source)

    if (isNil(stats) || !stats.isFile()) {
      throw new UploadError(404, 'Linked file not found')
    }

    const media = uploadPaths(id, current.ext).media
    const temp = `${media}${tempSuffix()}`

    await fs.mkdir(path.dirname(media), { recursive: true, mode: 0o700 })
    await fs.copyFile(source, temp)
    await fs.chmod(temp, 0o600)

    try {
      await unlinkMedia(media)

      await retryOnWindowsLock(() => {
        return fs.rename(temp, media)
      })
    } catch (error) {
      await fs.unlink(temp).catch(() => {})

      throw error
    }

    const pinned: UploadItem = {
      ...current,
      source: 'file',
      sizeBytes: stats.size,
      missing: false,
    }

    delete pinned.target
    delete pinned.linkMode
    delete pinned.sourceRecordId
    delete pinned.refVersionId
    delete pinned.sourceOutputId

    return saveUploadItem(pinned)
  })
}
