import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isEmpty, isNil } from 'lodash-es'

import { EDIT_STACK_FILE_NAME } from '@/core/edits/edit-stack-types'
import { importKindFromName, kindFromExt, kindFromName } from '@/core/media/media-kinds'
import type { MediaKind } from '@/core/media/media-types'
import { EditStackSchema } from '@/core/schemas/edit-stack'
import { FoldersFileSchema } from '@/core/schemas/folder-item'
import { UploadItemSchema } from '@/core/schemas/upload-item'

import { HttpError } from '../errors'
import {
  EDITS_DIR,
  FOLDERS_FILE,
  IMAGES_DIR,
  LEGACY_DOWNLOADS_DIR,
  UPLOADS_DIR,
  VIDEOS_DIR,
} from '../paths'
import { isOwnedName, readJson } from './json-file'
import { resolveInside, resolveRealInside, SafePathError } from './safe-path'
import { resolveUploadFilePath } from './upload-link-file'

class MediaRefError extends HttpError {}

export interface ResolvedMediaRef {
  absolutePath: string
  kind: MediaKind
  ref: string
}

function mediaRefToString(segments: string[]): string {
  return segments.join('/')
}

export function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
}

export async function resolveMediaRef(segments: string[]): Promise<ResolvedMediaRef> {
  const ref = mediaRefToString(segments)
  const [namespace, ...rest] = segments

  if (namespace === 'downloads' || namespace === 'videos') {
    return resolveDownload({ rest, ref, namespace })
  }

  if (namespace === 'images') {
    return resolveImage(rest, ref)
  }

  if (namespace === 'uploads') {
    return resolveUpload(rest, ref)
  }

  if (namespace === 'folders') {
    return resolveFolder(rest, ref)
  }

  if (namespace === 'edits') {
    return resolveEdit(rest, ref)
  }

  throw new MediaRefError(400, `Unknown media ref: ${ref}`)
}

interface ResolveDownloadParams {
  rest: string[]
  ref: string
  namespace: 'downloads' | 'videos'
}

async function resolveDownload(params: ResolveDownloadParams): Promise<ResolvedMediaRef> {
  const { rest, ref, namespace } = params
  const [name] = rest

  if (rest.length !== 1 || isNil(name)) {
    throw new MediaRefError(400, `Invalid ${namespace} ref: ${ref}`)
  }

  const kind = kindFromName(name)

  if (isNil(kind)) {
    throw new MediaRefError(400, `Unsupported media type: ${name}`)
  }

  const current = inside(VIDEOS_DIR, name)

  if (await isFile(current)) {
    return { absolutePath: current, kind, ref }
  }

  return { absolutePath: inside(LEGACY_DOWNLOADS_DIR, name), kind, ref }
}

async function isFile(file: string): Promise<boolean> {
  const stat = await fs.stat(file).catch(() => {
    return null
  })

  return stat?.isFile() === true
}

function resolveImage(rest: string[], ref: string): ResolvedMediaRef {
  const [name] = rest

  if (rest.length !== 1 || isNil(name) || name !== path.basename(name) || !isOwnedName(name)) {
    throw new MediaRefError(400, `Invalid images ref: ${ref}`)
  }

  const kind = kindFromName(name)

  if (isNil(kind)) {
    throw new MediaRefError(400, `Unsupported media type: ${name}`)
  }

  return { absolutePath: inside(IMAGES_DIR, name), kind, ref }
}

async function resolveUpload(rest: string[], ref: string): Promise<ResolvedMediaRef> {
  const [id] = rest

  if (rest.length !== 1 || isNil(id) || !isUuid(id)) {
    throw new MediaRefError(400, `Invalid uploads ref: ${ref}`)
  }

  const item = await readJson(path.join(UPLOADS_DIR, `${id}.json`), UploadItemSchema)

  if (!item) {
    throw new MediaRefError(404, `Upload not found: ${id}`)
  }

  const kind = kindFromExt(item.ext)

  if (isNil(kind)) {
    throw new MediaRefError(400, `Unsupported media type: ${item.ext}`)
  }

  const file = await resolveUploadFilePath(item)

  if (isNil(file)) {
    throw new MediaRefError(404, `Upload file missing: ${id}`)
  }

  try {
    await fs.stat(file)
  } catch {
    throw new MediaRefError(404, `Upload file missing: ${id}`)
  }

  return { absolutePath: file, kind, ref }
}

async function resolveFolder(rest: string[], ref: string): Promise<ResolvedMediaRef> {
  if (rest.length < 2) {
    throw new MediaRefError(400, `Invalid folders ref: ${ref}`)
  }

  const [folderId, ...rel] = rest
  const folders = await readJson(FOLDERS_FILE, FoldersFileSchema)

  const folder = folders?.find((item) => {
    return item.id === folderId
  })

  if (!folder) {
    throw new MediaRefError(404, `Folder not found: ${folderId}`)
  }

  const kind = importKindFromName(rel.at(-1) ?? '')

  if (isNil(kind)) {
    throw new MediaRefError(400, `Unsupported media type: ${ref}`)
  }

  const absolutePath = inside(folder.path, rel.join('/'))

  try {
    return { absolutePath: await resolveRealInside(folder.path, absolutePath), kind, ref }
  } catch (error) {
    // A removed folder or file throws ENOENT from realpath, not SafePathError.
    if (error instanceof SafePathError || isMissingPath(error)) {
      throw new MediaRefError(404, `File not found: ${ref}`)
    }

    throw error
  }
}

/**
 * A cover ref names a version id, and `stack.json` maps it to a file.
 * A bare owned file name inside the record directory resolves directly.
 */
async function resolveEdit(rest: string[], ref: string): Promise<ResolvedMediaRef> {
  if (rest.length !== 2) {
    throw new MediaRefError(400, `Invalid edits ref: ${ref}`)
  }

  const [recordId, target] = rest

  if (isNil(recordId) || isNil(target) || !isUuid(recordId)) {
    throw new MediaRefError(400, `Invalid edits ref: ${ref}`)
  }

  if (isUuid(target)) {
    return resolveEditVersion({ recordId, versionId: target, ref })
  }

  return resolveEditFile({ recordId, name: target, ref })
}

interface ResolveEditVersionParams {
  recordId: string
  versionId: string
  ref: string
}

async function resolveEditVersion(params: ResolveEditVersionParams): Promise<ResolvedMediaRef> {
  const { recordId, versionId, ref } = params
  const stackPath = path.join(EDITS_DIR, recordId, EDIT_STACK_FILE_NAME)
  const stack = await readJson(stackPath, EditStackSchema)

  if (isNil(stack)) {
    throw new MediaRefError(404, `Edit stack not found: ${recordId}`)
  }

  const version = stack.versions.find((entry) => {
    return entry.id === versionId
  })

  if (isNil(version)) {
    throw new MediaRefError(404, `Edit version not found: ${versionId}`)
  }

  const segments = version.file.split('/')

  if (segments[0] === 'edits') {
    const [, fileRecordId, name, ...extra] = segments

    if (fileRecordId !== recordId || isNil(name) || !isEmpty(extra)) {
      throw new MediaRefError(400, `Invalid edit file ref: ${version.file}`)
    }

    return resolveEditFile({ recordId, name, ref })
  }

  const resolved = await resolveMediaRef(segments)

  return { ...resolved, ref }
}

interface ResolveEditFileParams {
  recordId: string
  name: string
  ref: string
}

function resolveEditFile(params: ResolveEditFileParams): ResolvedMediaRef {
  const { recordId, name, ref } = params
  const kind = kindFromName(name)

  if (name !== path.basename(name) || !isOwnedName(name) || isNil(kind)) {
    throw new MediaRefError(400, `Invalid edit file: ${name}`)
  }

  return {
    absolutePath: inside(path.join(EDITS_DIR, recordId), name),
    kind,
    ref,
  }
}

function isMissingPath(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function inside(root: string, rel: string): string {
  try {
    return resolveInside(root, rel)
  } catch (error) {
    if (error instanceof SafePathError) {
      throw new MediaRefError(400, error.message)
    }

    throw error
  }
}
