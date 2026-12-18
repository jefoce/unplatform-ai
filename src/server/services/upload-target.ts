import 'server-only'

import fs from 'node:fs/promises'
import path from 'node:path'

import { isString } from 'lodash-es'

import { isNonEmptyString } from '@/core/guards'
import type { UploadItem } from '@/core/schemas/upload-item'

import { UploadError } from '../errors'
import { resolveInside, resolveRealInside, SafePathError } from '../fs/safe-path'
import { getFolder } from '../repos/folders'
import { listUploadRecords } from '../repos/upload-record'

interface LinkIdentity {
  sourceRecordId?: string
  refVersionId?: string | null
  sourceOutputId?: string
}

export function isLinkIdentityChanged(existing: UploadItem, source: LinkIdentity): boolean {
  return isNonEmptyString(source.sourceRecordId) && !sameSource(existing, source)
}

function sameSource(a: UploadItem, b: LinkIdentity): boolean {
  if (a.sourceRecordId !== b.sourceRecordId) {
    return false
  }

  if ((a.refVersionId ?? null) !== (b.refVersionId ?? null)) {
    return false
  }

  return (a.sourceOutputId ?? null) === (b.sourceOutputId ?? null)
}

interface ResolveUploadTargetParams {
  absPath: string
  folderId?: string
  relPath?: string
}

export interface UploadTarget {
  path: string
  real: string
}

/** Resolves the requested path and its real target, keeping folder links inside the folder. */
export async function resolveUploadTarget(
  params: ResolveUploadTargetParams,
): Promise<UploadTarget> {
  const { absPath, folderId, relPath } = params

  if (isNonEmptyString(folderId) && isString(relPath)) {
    const folder = await getFolder(folderId)

    if (!folder) {
      throw new UploadError(404, `Folder not found: ${folderId}`)
    }

    return realInside({ root: folder.path, path: inside(folder.path, relPath) })
  }

  if (!path.isAbsolute(absPath)) {
    throw new UploadError(400, 'Path must be absolute')
  }

  return {
    path: absPath,
    real: await fs.realpath(absPath).catch(() => {
      return absPath
    }),
  }
}

/**
 * Existing upload linked to this real target, or to the same record version.
 * Matched from one record pass.
 */
export async function findLinkedUpload(
  target: string,
  source: LinkIdentity = {},
): Promise<UploadItem | null> {
  const records = await listUploadRecords()

  for (const record of records) {
    if (record.source === 'link' && record.target === target) {
      return record
    }
  }

  if (!isNonEmptyString(source.sourceRecordId)) {
    return null
  }

  return (
    records.find((record) => {
      return record.source === 'link' && sameSource(record, source)
    }) ?? null
  )
}

function inside(root: string, rel: string): string {
  try {
    return resolveInside(root, rel)
  } catch (error) {
    if (error instanceof SafePathError) {
      throw new UploadError(400, error.message)
    }

    throw error
  }
}

interface RealInsideParams {
  root: string
  path: string
}

async function realInside(params: RealInsideParams): Promise<UploadTarget> {
  const { root, path: requested } = params

  try {
    return { path: requested, real: await resolveRealInside(root, requested) }
  } catch (error) {
    if (error instanceof SafePathError) {
      throw new UploadError(404, 'File not found')
    }

    throw error
  }
}
