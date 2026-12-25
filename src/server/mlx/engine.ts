import 'server-only'

import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { promisify } from 'node:util'

import { isNil } from 'lodash-es'

import { messageOf } from '@/core/errors'
import type { MlxEngineState, MlxEngineView } from '@/core/mlx/installed-model'

import { HttpError } from '../errors'
import { renamePath } from '../fs/atomic-file'
import { removeTreeIn } from '../fs/remove-tree'
import { globalState } from '../global-state'
import { sizeOrNull, unlinkIfPresent } from '../models/store'
import { ENGINES_DIR } from '../paths'
import { engineArchiveOf } from './engine-archive'
import { assertEngineRuns } from './engine-check'
import { isMlxMockMode, mlxEngineRelease } from './mock'
import { stayAwake } from './stay-awake'

const run = promisify(execFile)

/** Darwin 24 is macOS 15. */
const MIN_DARWIN_MAJOR = 24

const RELEASE = mlxEngineRelease()
const ENGINE_ROOT = path.join(ENGINES_DIR, 'mlx')
const VERSION_NAME = /^\d+\.\d+\.\d+$/

/** Kept when a download breaks, so the next try goes on from there. */
const PART_FILE = path.join(ENGINE_ROOT, `.download-${RELEASE.version}.part`)

/** Results and uploads of this session. The app copies a result into History at once. */
export const MLX_WORK_DIR = path.join(ENGINES_DIR, 'mlx-work')
export const MLX_BIN_DIR = path.join(MLX_WORK_DIR, 'bin')

interface EngineTask {
  state: Extract<MlxEngineState, 'installing' | 'failed'> | null
  error: string | null
}

const task = globalState<EngineTask>('mlxEngineTask', () => {
  return { state: null, error: null }
})

export function mlxEngineDir(): string {
  return path.join(ENGINE_ROOT, RELEASE.version)
}

function unsupportedReason(): string | null {
  if (isMlxMockMode()) {
    return null
  }

  if (process.platform !== 'darwin' || process.arch !== 'arm64') {
    return 'Only for Macs with Apple Silicon.'
  }

  if (Number(os.release().split('.')[0]) < MIN_DARWIN_MAJOR) {
    return 'Needs macOS 15 or later.'
  }

  return null
}

export async function isMlxEngineInstalled(): Promise<boolean> {
  return !isNil(await sizeOrNull(path.join(mlxEngineDir(), 'worker.py')))
}

/** True after an update of the app that needs a newer engine than the one on disk. */
export async function hasOldMlxEngine(): Promise<boolean> {
  if (await isMlxEngineInstalled()) {
    return false
  }

  const names = await fs.readdir(ENGINE_ROOT).catch(() => {
    return []
  })

  return names.some((name) => {
    return VERSION_NAME.test(name)
  })
}

export async function mlxEngineView(): Promise<MlxEngineView> {
  const { version, archiveBytes } = RELEASE
  const reason = unsupportedReason()
  const shared = { version, bytesTotal: archiveBytes, bytesDone: 0 }

  if (!isNil(reason)) {
    return { ...shared, state: 'unsupported', reason }
  }

  if (!isNil(task.state)) {
    const bytesDone = (await sizeOrNull(PART_FILE)) ?? 0

    return { ...shared, bytesDone, state: task.state, reason: task.error }
  }

  const isInstalled = await isMlxEngineInstalled()
  const state = isInstalled ? 'installed' : 'absent'

  return { ...shared, state, reason: null }
}

interface InstallHandlers {
  onInstalled: () => void
  onFailed: () => void
}

/** Returns at once. The view reports progress and failure. */
export function startMlxEngineInstall(handlers: InstallHandlers): void {
  const reason = unsupportedReason()

  if (!isNil(reason)) {
    throw new HttpError(400, reason)
  }

  if (task.state === 'installing') {
    return
  }

  task.state = 'installing'
  task.error = null

  // An idle Mac would otherwise fall asleep in the middle of the download.
  const allowSleep = stayAwake()

  void installEngine()
    .finally(allowSleep)
    .then(() => {
      task.state = null
      handlers.onInstalled()
    })
    .catch((error: unknown) => {
      task.state = 'failed'
      task.error = messageOf(error, 'Install failed')
      console.error('[mlx] engine install failed', task.error)
      handlers.onFailed()
    })
}

export async function removeMlxEngine(): Promise<void> {
  if (task.state === 'installing') {
    throw new HttpError(409, 'The engine is being installed')
  }

  task.state = null
  await removeTreeIn({ root: ENGINES_DIR, dir: ENGINE_ROOT })
}

async function removeOldVersions(): Promise<void> {
  for (const name of await fs.readdir(ENGINE_ROOT)) {
    if (name !== RELEASE.version) {
      await removeTreeIn({ root: ENGINES_DIR, dir: path.join(ENGINE_ROOT, name) })
    }
  }
}

async function installEngine(): Promise<void> {
  if (await isMlxEngineInstalled()) {
    return
  }

  const archive = await engineArchiveOf({
    release: RELEASE,
    part: PART_FILE,
    fetcher: fetch,
  })

  const temp = path.join(ENGINE_ROOT, `.tmp-${randomUUID()}`)

  await fs.mkdir(temp, { recursive: true, mode: 0o700 })

  try {
    // The archive is ours and its hash is checked. The system tar keeps folders and mode bits.
    await run('/usr/bin/tar', ['-xzf', archive, '-C', temp])
    await assertEngineRuns(temp)
    await renamePath(temp, mlxEngineDir())
    await unlinkIfPresent(PART_FILE)
    await removeOldVersions()
  } catch (error) {
    await removeTreeIn({ root: ENGINES_DIR, dir: temp })

    throw error
  }
}
