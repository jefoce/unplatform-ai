import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import { isNonEmptyString } from '@/core/guards'
import { type EditStack, EditStackSchema, type EditVersion } from '@/core/schemas/edit-stack'
import { GenerationRecordSchema } from '@/core/schemas/generation-record'
import {
  type ImageRecord,
  ImageRecordSchema,
  type ImageSavedOutput,
} from '@/core/schemas/image-record'
import type { UploadItem } from '@/core/schemas/upload-item'

import {
  downloadPaths,
  EDITS_DIR,
  IMAGES_DIR,
  LEGACY_DOWNLOADS_DIR,
  UPLOADS_DIR,
  VIDEOS_DIR,
} from '../paths'
import { readJson } from './json-file'
import { resolveInside } from './safe-path'

async function isFile(file: string): Promise<boolean> {
  const stat = await fs.stat(file).catch(() => {
    return null
  })

  return stat?.isFile() === true
}

async function downloadFile(name: string): Promise<string | null> {
  if (isNil(name) || name !== path.basename(name)) {
    return null
  }

  const current = resolveInside(VIDEOS_DIR, name)

  if (await isFile(current)) {
    return current
  }

  return resolveInside(LEGACY_DOWNLOADS_DIR, name)
}

async function mediaFilePath(value: string): Promise<string | null> {
  const [namespace, ...rest] = value.split('/')

  if (isEmpty(rest)) {
    return null
  }

  try {
    if (namespace === 'videos' || namespace === 'downloads') {
      return await downloadFile(rest.join('/'))
    }

    if (namespace === 'images') {
      return resolveInside(IMAGES_DIR, rest.join('/'))
    }

    if (namespace === 'edits') {
      return resolveInside(EDITS_DIR, rest.join('/'))
    }

    if (namespace === 'uploads') {
      return resolveInside(UPLOADS_DIR, rest.join('/'))
    }
  } catch {
    return null
  }

  return null
}

async function readStack(recordId: string): Promise<EditStack | null> {
  return readJson(path.join(EDITS_DIR, recordId, EDIT_STACK_FILE_NAME), EditStackSchema)
}

function completedVersion(versions: readonly EditVersion[], versionId: string): EditVersion | null {
  return (
    versions.find((entry) => {
      const isSelected = entry.id === versionId || entry.toolId === versionId

      return isSelected && entry.status === 'completed'
    }) ?? null
  )
}

function coverVersion(stack: EditStack): EditVersion | null {
  return (
    stack.versions.find((entry) => {
      return entry.id === stack.coverId && entry.status === 'completed'
    }) ?? null
  )
}

function savedOutputOf(record: ImageRecord, outputId?: string): ImageSavedOutput | null {
  const saved = record.outputs.filter((output): output is ImageSavedOutput => {
    return output.status === 'saved'
  })

  if (isNonEmptyString(outputId)) {
    return (
      saved.find((entry) => {
        return entry.id === outputId
      }) ?? null
    )
  }

  return saved[0] ?? null
}

async function imageLinkedFile(item: UploadItem): Promise<string | null> {
  const record = await readJson(
    path.join(IMAGES_DIR, `${item.sourceRecordId ?? ''}.json`),
    ImageRecordSchema,
  )

  if (isNil(record)) {
    return null
  }

  const stack = await readStack(record.id)
  const versionId = item.refVersionId

  if (isNonEmptyString(versionId) && !isNil(stack)) {
    const version = completedVersion(stack.versions, versionId)

    if (isNil(version)) {
      return null
    }

    return mediaFilePath(version.file)
  }

  if (!isNil(stack)) {
    const cover = coverVersion(stack)

    if (!isNil(cover)) {
      return mediaFilePath(cover.file)
    }
  }

  const output = savedOutputOf(record, item.sourceOutputId)

  if (isNil(output)) {
    return null
  }

  try {
    return resolveInside(IMAGES_DIR, path.basename(output.file))
  } catch {
    return null
  }
}

async function videoLinkedFile(item: UploadItem): Promise<string | null> {
  const record = await readJson(
    downloadPaths(item.sourceRecordId ?? '').json,
    GenerationRecordSchema,
  )

  if (isNil(record)) {
    return null
  }

  const stack = await readStack(record.id)
  const versionId = item.refVersionId

  if (isNonEmptyString(versionId) && !isNil(stack)) {
    const version = completedVersion(stack.versions, versionId)

    if (isNil(version)) {
      return null
    }

    return mediaFilePath(version.file)
  }

  if (!isNil(stack)) {
    const cover = coverVersion(stack)

    if (!isNil(cover)) {
      return mediaFilePath(cover.file)
    }
  }

  const file = record.output?.video

  if (!isNonEmptyString(file)) {
    return null
  }

  return downloadFile(path.basename(file))
}

/**
 * Current file of an app-owned upload link, resolved through its record and version.
 * Null when the upload is not an app-owned link or the record version cannot resolve.
 */
export async function resolveLinkedUploadFile(item: UploadItem): Promise<string | null> {
  if (item.source !== 'link' || !isNonEmptyString(item.sourceRecordId)) {
    return null
  }

  if (item.kind === 'image') {
    return imageLinkedFile(item)
  }

  if (item.kind === 'video') {
    return videoLinkedFile(item)
  }

  return null
}

export function isIdLinkedUpload(item: UploadItem): boolean {
  return item.source === 'link' && isNonEmptyString(item.sourceRecordId)
}

/**
 * File to stat for an upload: id-resolved for app-owned links, media path otherwise.
 */
export async function resolveUploadFilePath(item: UploadItem): Promise<string | null> {
  if (isIdLinkedUpload(item)) {
    return resolveLinkedUploadFile(item)
  }

  return resolveInside(UPLOADS_DIR, `${item.id}${item.ext}`)
}
