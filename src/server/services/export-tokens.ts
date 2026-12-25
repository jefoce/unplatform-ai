import 'server-only'

import path from 'node:path'

import { isNil } from 'lodash-es'

import { EXPORT_TOKEN_TTL_MS } from '@/core/constants'

import { type FileStamp, fileStamp } from '../fs/file-stamp'
import { globalState } from '../global-state'

/** `replaces` is the file the dialog agreed to replace. Null means that the name was free. */
export interface ExportGrant {
  replaces: FileStamp | null
}

interface StoredGrant extends ExportGrant {
  expiresAt: number
}

type ExportTokens = Map<string, StoredGrant>

interface FolderGrant {
  uses: number
  expiresAt: number
}

const tokens = globalState<ExportTokens>('exportTokens', () => {
  return new Map()
})

const folders = globalState<Map<string, FolderGrant>>('exportFolders', () => {
  return new Map()
})

function keyOf(target: string): string {
  return path.resolve(target)
}

/** Remembers one path returned by a save dialog, and the file that was there. */
export function rememberExportPath(target: string, replaces: FileStamp | null = null): void {
  pruneExpired()
  tokens.set(keyOf(target), { replaces, expiresAt: Date.now() + EXPORT_TOKEN_TTL_MS })
}

/** For a dialog that asked before it returned a taken name, so the file there may go. */
export async function rememberPickedPath(target: string): Promise<void> {
  rememberExportPath(target, await fileStamp(target))
}

/** Once for a path the save dialog returned in the last 10 minutes, else null. */
export function takeExportGrant(target: string): ExportGrant | null {
  pruneExpired()

  const key = keyOf(target)
  const grant = tokens.get(key)

  if (isNil(grant)) {
    return null
  }

  tokens.delete(key)

  return { replaces: grant.replaces }
}

/** For a write that follows the dialog at once, so nothing can change in between. */
export function consumeExportPath(target: string): boolean {
  return !isNil(takeExportGrant(target))
}

/** Remembers a folder the desktop dialog returned, for `uses` batch requests. */
export function rememberExportFolder(dir: string, uses: number): void {
  pruneExpired()
  folders.set(keyOf(dir), { uses, expiresAt: Date.now() + EXPORT_TOKEN_TTL_MS })
}

/** True while a dialog folder grant still has uses left. */
export function consumeExportFolder(dir: string): boolean {
  pruneExpired()

  const key = keyOf(dir)
  const grant = folders.get(key)

  if (!grant) {
    return false
  }

  grant.uses -= 1

  if (grant.uses <= 0) {
    folders.delete(key)
  }

  return true
}

function pruneExpired(): void {
  const now = Date.now()

  for (const [key, grant] of tokens) {
    if (grant.expiresAt <= now) {
      tokens.delete(key)
    }
  }

  for (const [key, grant] of folders) {
    if (grant.expiresAt <= now) {
      folders.delete(key)
    }
  }
}
