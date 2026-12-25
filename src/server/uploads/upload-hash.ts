import 'server-only'

import fs from 'node:fs/promises'

import { isEmpty, isNil } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import { isDrawnWith } from '@/core/scene/scene-settings'
import type { UploadItem } from '@/core/schemas/upload-item'

import { resolveUploadFilePath } from '../fs/upload-link-file'
import { globalState } from '../global-state'
import { uploadPaths, UPLOADS_DIR } from '../paths'
import { listUploadRecords, loadUploadRecord, updateUpload } from '../repos/upload-record'
import { uploadExists } from '../repos/uploads'
import { hashFile } from '../storage/hash'
import { withLock } from '../sync/lock'

interface SizeIndex {
  sizes: Map<number, Set<string>>
  ready: Promise<void> | null
}

interface PathHashEntry {
  size: number
  mtimeMs: number
  sha256: string
}

interface MatchByHashParams {
  sha256: string
  size: number
  sourceRecordId?: string
  refVersionId?: string | null
  sourceOutputId?: string

  /**
   * Only a file drawn with these 3D settings counts. Two scenes can look the same, and
   * a run must reopen the one that was chosen, so each keeps its own record.
   */
  sceneHash?: string
}

interface UploadSizeParams {
  id: string
  size: number
}

interface DigestEntry {
  item: UploadItem
  sha256: string
}

interface AddSizeParams {
  sizes: Map<number, Set<string>>
  size: number
  id: string
}

const pathHashes = globalState<Map<string, PathHashEntry>>('uploadPathHashes', () => {
  return new Map()
})

function getIndex(): SizeIndex {
  return globalState<SizeIndex>(`uploadSizes:${UPLOADS_DIR}`, () => {
    return { sizes: new Map(), ready: null }
  })
}

function addSize(params: AddSizeParams): void {
  const { sizes, size, id } = params
  const ids = sizes.get(size) ?? new Set<string>()

  ids.add(id)
  sizes.set(size, ids)
}

/** Buckets every record by size. Reads json only, never media. */
async function buildSizes(): Promise<void> {
  const index = getIndex()
  const records = await listUploadRecords()

  for (const record of records) {
    addSize({ sizes: index.sizes, size: record.sizeBytes, id: record.id })
  }
}

async function ensureSizes(): Promise<SizeIndex> {
  const index = getIndex()

  index.ready ??= buildSizes().catch((error: unknown) => {
    index.ready = null

    throw error
  })

  await index.ready

  return index
}

/** True when the size bucket holds at least one record. */
export async function hasSizeCandidate(size: number): Promise<boolean> {
  const index = await ensureSizes()

  return !isEmpty(index.sizes.get(size))
}

/** Returns the live upload with this digest, hashing each size candidate once. */
export async function matchByHash(params: MatchByHashParams): Promise<UploadItem | null> {
  const { sha256, size } = params
  const index = await ensureSizes()
  const ids = index.sizes.get(size)

  if (isNil(ids) || isEmpty(ids)) {
    return null
  }

  for (const id of ids) {
    const record = await loadUploadRecord(id)

    if (isNil(record) || !(await uploadExists(record)) || isOtherFile(record, params)) {
      continue
    }

    const candidate = await digestOf(record)

    if (isNil(candidate)) {
      ids.delete(id)

      continue
    }

    if (candidate.sha256 === sha256) {
      return { ...candidate.item, missing: false }
    }
  }

  return null
}

/** Same bytes, but the record stands for something else. */
function isOtherFile(record: UploadItem, params: MatchByHashParams): boolean {
  if (!isNil(params.sceneHash) && !isDrawnWith(record, params.sceneHash)) {
    return true
  }

  return isNonEmptyString(params.sourceRecordId) && conflictsWithSource(record, params)
}

/**
 * A link to a History item must keep naming it, so a loose file with the same bytes is no
 * match. An edit of that item would otherwise become a new item.
 */
function conflictsWithSource(record: UploadItem, params: MatchByHashParams): boolean {
  return (
    record.sourceRecordId !== params.sourceRecordId ||
    (record.refVersionId ?? null) !== (params.refVersionId ?? null) ||
    (record.sourceOutputId ?? null) !== (params.sourceOutputId ?? null)
  )
}

/** Adds an id to its size bucket. The digest lives on the record. */
export function rememberUpload(params: UploadSizeParams): void {
  const { id, size } = params

  addSize({ sizes: getIndex().sizes, size, id })
}

/**
 * Drops an id from its size bucket.
 */
export function forgetUpload(params: UploadSizeParams): void {
  const { id, size } = params

  getIndex().sizes.get(size)?.delete(id)
}

/**
 * Drops cached path digests for a removed upload.
 */
export function forgetUploadPathHashes(record: UploadItem): void {
  pathHashes.delete(uploadPaths(record.id, record.ext).media)

  if (isNonEmptyString(record.target)) {
    pathHashes.delete(record.target)
  }
}

/** Reuses the digest while the file's size and mtime stay the same. */
export async function hashPathCached(file: string): Promise<string> {
  const stats = await fs.stat(file)
  const cached = pathHashes.get(file)

  if (cached?.size === stats.size && cached.mtimeMs === stats.mtimeMs) {
    return cached.sha256
  }

  const digest = await hashFile(file)

  pathHashes.set(file, {
    size: digest.size,
    mtimeMs: digest.mtimeMs,
    sha256: digest.sha256Hex,
  })

  return digest.sha256Hex
}

/**
 * Serializes work per size so two uploads of the same bytes cannot race.
 */
export function runWithHashLock<T>(size: number, task: () => Promise<T>): Promise<T> {
  return withLock(`uploadSize:${size}`, task)
}

interface ReuseOrStoreUploadParams {
  sha256: string
  size: number

  /** Names the 3D settings. Equal bytes of other settings are another file. */
  sceneHash?: string
  store: () => Promise<UploadItem>
}

/**
 * Returns an upload with the same bytes, otherwise runs store under the size lock.
 */
export async function reuseOrStoreUpload(params: ReuseOrStoreUploadParams): Promise<UploadItem> {
  const { sha256, size, sceneHash, store } = params

  return runWithHashLock(size, async () => {
    const existing = await matchByHash({ sha256, size, sceneHash })

    if (existing) {
      return existing
    }

    return store()
  })
}

async function digestOf(record: UploadItem): Promise<DigestEntry | null> {
  if (isNonEmptyString(record.sha256)) {
    return { item: record, sha256: record.sha256 }
  }

  const file = await resolveUploadFilePath(record)

  if (isNil(file)) {
    return null
  }

  const sha256 = await hashPathCached(file)

  const saved = await updateUpload(record.id, (current) => {
    return { ...current, sha256 }
  })

  return { item: saved ?? { ...record, sha256 }, sha256 }
}
