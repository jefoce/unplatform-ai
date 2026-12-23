import 'server-only'

import { realpathSync } from 'node:fs'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { isNil, orderBy } from 'lodash-es'

import type { BrowseResult } from '@/core/api/folders'

import { HttpError } from '../errors'
import { isInside } from './safe-path'

class BrowseError extends HttpError {}

export interface BrowseInput {
  path?: string
  hidden?: boolean
}

const VOLUMES_ROOT = '/Volumes'

const DARWIN_SYSTEM_DIRS = [
  '/System',
  '/Library',
  '/usr',
  '/bin',
  '/sbin',
  '/private',
  '/dev',
  '/cores',
  '/opt',
]

const WINDOWS_SYSTEM_NAMES = ['Windows', 'Program Files', 'Program Files (x86)', 'ProgramData']

let cachedHome: string | null = null

/**
 * Real path of the home folder.
 * A home can sit behind a symlink, like the macOS temp folder under /private.
 */
function homeRealPath(): string {
  if (!isNil(cachedHome)) {
    return cachedHome
  }

  try {
    cachedHome = realpathSync(os.homedir())
  } catch {
    cachedHome = os.homedir()
  }

  return cachedHome
}

/**
 * Clamps browsing to the home folder, mounted volumes and Windows drives.
 */
export function isBrowsablePath(real: string): boolean {
  if (isInside(homeRealPath(), real)) {
    return true
  }

  if (
    process.platform === 'darwin' &&
    DARWIN_SYSTEM_DIRS.some((dir) => {
      return isInside(dir, real)
    })
  ) {
    return false
  }

  if (process.platform === 'win32' && isWindowsSystemPath(real)) {
    return false
  }

  if (process.platform === 'darwin') {
    return isInside(VOLUMES_ROOT, real)
  }

  return process.platform === 'win32'
}

function isWindowsSystemPath(real: string): boolean {
  const root = path.parse(real).root

  return WINDOWS_SYSTEM_NAMES.some((name) => {
    return isInside(path.join(root, name), real)
  })
}

export async function browseDirectories(input: BrowseInput): Promise<BrowseResult> {
  const isRequested = isNil(input.path) || input.path.trim() === ''
  let requested = os.homedir()

  if (!isRequested) {
    requested = input.path ?? ''
  }

  if (!path.isAbsolute(requested)) {
    throw new BrowseError(400, 'Path must be absolute')
  }

  let real: string

  try {
    real = await fs.realpath(/*turbopackIgnore: true*/ requested)
  } catch {
    throw new BrowseError(404, 'Path not found')
  }

  const stats = await fs.stat(real)

  if (!stats.isDirectory()) {
    throw new BrowseError(400, 'Not a directory')
  }

  if (!isBrowsablePath(real)) {
    throw new BrowseError(403, 'Path is outside the allowed folders')
  }

  const entries = await fs.readdir(real, { withFileTypes: true })

  const dirs = orderBy(
    entries
      .filter((entry) => {
        return entry.isDirectory()
      })
      .filter((entry) => {
        return input.hidden === true || !entry.name.startsWith('.')
      })
      .map((entry) => {
        return { name: entry.name, path: path.join(real, entry.name) }
      }),
    ['name'],
    ['asc'],
  )

  let parent: string | null = path.dirname(real)

  if (real === path.parse(real).root || !isBrowsablePath(parent)) {
    parent = null
  }

  return { path: real, parent, dirs }
}
