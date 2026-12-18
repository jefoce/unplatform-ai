import 'server-only'

import { createHash, randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

import { isNil, uniq } from 'lodash-es'

import { type UploadsById } from '@/core/api/uploads'
import { isNonEmptyString } from '@/core/guards'
import { extWithDot, mimeFromExt } from '@/core/media/media-kinds'
import type { GenerationInput } from '@/core/schemas/generation-record'
import { type LinkMode, type UploadItem } from '@/core/schemas/upload-item'
import { inputIds } from '@/core/submit-state'

import { UploadError } from '../errors'
import { removeOwnedFile, writeJsonAtomic } from '../fs/json-file'
import { isUuid } from '../fs/media-ref'
import { removeEncoded } from '../media/image-cache'
import { STORAGE_TMP_DIR, tempSuffix, uploadPaths } from '../paths'
import { getGeneration, listActiveGenerations } from '../repos/generations'
import { listImages } from '../repos/images'
import { listUploadRecords, loadUploadRecord, rememberUpload } from '../repos/upload-record'
import { deleteUploadFiles, getUpload, saveFileUpload } from '../repos/uploads'
import { getObjectStore } from '../storage/registry'
import { withLock } from '../sync/lock'
import { resolveRefVersion } from '../tools/source'
import {
  forgetUpload,
  forgetUploadPathHashes,
  hashPathCached,
  hasSizeCandidate,
  matchByHash,
  rememberUpload as rememberUploadSize,
  runWithHashLock,
} from './upload-hash'
import { isUploadBusy } from './upload-in-use'
import { assertSupported, probe } from './upload-probe'
import { findLinkedUpload, isLinkIdentityChanged, resolveUploadTarget } from './upload-target'

interface CreateFileUploadParams {
  bytes: Uint8Array
  originalName: string
}

interface LinkUploadParams {
  absPath: string
  folderId?: string
  relPath?: string
  sourceRecordId?: string
  refVersionId?: string | null
  sourceOutputId?: string
}

/** Reuses an upload with the same bytes, otherwise probes and stores them. */
export async function createFileUpload(params: CreateFileUploadParams): Promise<UploadItem> {
  const { bytes, originalName } = params
  const ext = extWithDot(originalName)
  const kind = assertSupported(ext)
  const sha256 = createHash('sha256').update(bytes).digest('hex')
  const size = bytes.length

  return runWithHashLock(size, async () => {
    const existing = await matchByHash({ sha256, size })

    if (existing) {
      return existing
    }

    const temp = path.join(STORAGE_TMP_DIR, `upload-probe${tempSuffix()}${ext}`)

    await fs.mkdir(STORAGE_TMP_DIR, { recursive: true, mode: 0o700 })
    await fs.writeFile(temp, bytes, { mode: 0o600 })

    try {
      const meta = await probe(temp, kind)
      const item = await saveFileUpload({ bytes, originalName, sha256, ...meta })

      rememberUploadSize({ id: item.id, size })

      return item
    } finally {
      await fs.unlink(temp).catch(() => {})
    }
  })
}

async function reuseLinkUpload(
  existing: UploadItem,
  params: LinkUploadParams,
): Promise<UploadItem> {
  if (!isLinkIdentityChanged(existing, params)) {
    return { ...existing, missing: false }
  }

  const linked: UploadItem = {
    ...existing,
    sourceRecordId: params.sourceRecordId,
    refVersionId: params.refVersionId ?? null,
    sourceOutputId: params.sourceOutputId,
  }

  await writeJsonAtomic({ file: uploadPaths(existing.id, existing.ext).json, data: linked })
  await rememberUpload(linked)

  return { ...linked, missing: false }
}

/**
 * Links a disk file, falling back to hard link then copy, or reuses an existing link.
 */
export async function createLinkUpload(params: LinkUploadParams): Promise<UploadItem> {
  const requested = await resolveUploadTarget(params)

  const stats = await fs.stat(requested.path).catch(() => {
    return null
  })

  if (!stats) {
    throw new UploadError(404, 'File not found')
  }

  if (!stats.isFile()) {
    throw new UploadError(400, 'Not a file')
  }

  const ext = extWithDot(path.basename(requested.path))
  const kind = assertSupported(ext)
  const mime = mimeFromExt(ext)

  if (!isNonEmptyString(mime)) {
    throw new UploadError(400, `Unsupported file type: ${ext}`)
  }

  const target = requested.real
  const existing = await findLinkedUpload(target, params)

  if (existing) {
    return reuseLinkUpload(existing, params)
  }

  const size = stats.size

  return runWithHashLock(size, async () => {
    if (await hasSizeCandidate(size)) {
      const sha256 = await hashPathCached(target)

      const match = await matchByHash({
        sha256,
        size,
        sourceRecordId: params.sourceRecordId,
        refVersionId: params.refVersionId,
        sourceOutputId: params.sourceOutputId,
      })

      if (match) {
        return match
      }
    }

    const meta = await probe(target, kind)
    const id = randomUUID()
    const paths = uploadPaths(id, ext)
    const linkMode = await linkOrCopy(target, paths.media)

    const item: UploadItem = {
      id,
      source: 'link',
      kind,
      mime,
      ext,
      originalName: path.basename(requested.path),
      target,
      linkMode,
      sizeBytes: size,
      createdAt: new Date().toISOString(),
      ...meta,
    }

    if (isNonEmptyString(params.sourceRecordId)) {
      item.sourceRecordId = params.sourceRecordId
      item.refVersionId = params.refVersionId ?? null

      if (isNonEmptyString(params.sourceOutputId)) {
        item.sourceOutputId = params.sourceOutputId
      }
    }

    try {
      await writeJsonAtomic({ file: paths.json, data: item })
    } catch (error) {
      await removeOwnedFile(paths.media)

      throw error
    }

    await rememberUpload(item)
    rememberUploadSize({ id, size })

    return item
  })
}

/**
 * Loads the uploads for an explicit id list, skipping ids that no longer exist.
 */
export async function loadUploadsByIds(ids: readonly string[]): Promise<UploadsById> {
  const items = await Promise.all(
    uniq(ids).map((id) => {
      return getUpload(id)
    }),
  )

  return Object.fromEntries(
    items
      .filter((item): item is UploadItem => {
        return !isNil(item)
      })
      .map((item) => {
        return [item.id, item]
      }),
  )
}

/**
 * Loads only uploads referenced by the normalized input.
 */
export async function loadUploads(input: GenerationInput): Promise<UploadsById> {
  return loadUploadsByIds(inputIds(input))
}

/** Symlinks a completed generation's mp4 as a video reference. */
export async function createGenerationLinkUpload(
  generationId: string,
  versionId?: string,
): Promise<UploadItem> {
  const record = await getGeneration(generationId)

  if (record?.status !== 'completed') {
    throw new UploadError(404, 'Generation not found')
  }

  const source = await resolveRefVersion({
    ref: { id: generationId, versionId },
    kind: 'video',
    action: 'Link',
  })

  return createLinkUpload({
    absPath: source.file,
    sourceRecordId: generationId,
    refVersionId: source.parentVersionId,
  })
}

/**
 * Unlinks the media path and json only.
 * A link's target is never touched.
 */
export async function removeUpload(id: string): Promise<void> {
  if (!isUuid(id)) {
    return
  }

  await withLock(`upload:${id}`, async () => {
    const record = await loadUploadRecord(id)
    const generations = await listActiveGenerations()
    const images = await listImages()

    if (isUploadBusy({ id, generations, images })) {
      throw new UploadError(409, 'Used by a running generation')
    }

    let isShared = true

    if (record?.remote) {
      isShared = await sharesRemote(record)
    }

    await deleteUploadFiles({ id, ext: record?.ext ?? '' })
    await removeEncoded(id)

    if (record) {
      forgetUpload({ id, size: record.sizeBytes })
      forgetUploadPathHashes(record)
    }

    if (record?.remote && !isShared) {
      await deleteRemote(record.remote.key)
    }
  })
}

/** Symlink first, then hard link, then copy. Windows often denies symlinks. */
async function linkOrCopy(target: string, media: string): Promise<LinkMode> {
  try {
    await fs.symlink(target, media, 'file')

    return 'symlink'
  } catch {
    // EPERM without Developer Mode or EXDEV across volumes.
  }

  try {
    await fs.link(target, media)

    return 'hardlink'
  } catch {
    await fs.copyFile(target, media)

    return 'copy'
  }
}

async function sharesRemote(item: UploadItem): Promise<boolean> {
  const records = await listUploadRecords()

  return records.some((record) => {
    return record.id !== item.id && record.remote?.sha256 === item.remote?.sha256
  })
}

async function deleteRemote(key: string): Promise<void> {
  try {
    await getObjectStore()?.delete(key)
  } catch {
    // Best effort: a failed remote delete must not block local cleanup.
  }
}
